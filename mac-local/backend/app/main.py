from datetime import date, datetime, timedelta, timezone
from contextlib import closing
from io import BytesIO
import asyncio, hashlib, json, logging, os, re, secrets, shutil, sqlite3, tempfile, threading, time
from pathlib import Path
from zoneinfo import ZoneInfo
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func, inspect, text, or_
from sqlalchemy.exc import IntegrityError
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from .database import Base, engine, get_db, SessionLocal
from .models import User, Customer, Demand, Quote, Interaction, ActivityEvent
from .auth import hash_password, verify_password, create_token, current_user, admin_user
from .phone import normalize_phone, detect_country_hint, standard_country_code

PROJECT_DIR = Path(__file__).resolve().parents[2]
FRONTEND_DIR = PROJECT_DIR / "frontend"

Base.metadata.create_all(bind=engine)

def ensure_schema():
    user_columns={c["name"] for c in inspect(engine).get_columns("users")}
    if "session_version" not in user_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0"))
    columns={c["name"] for c in inspect(engine).get_columns("customers")}
    if "followup_stage" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN followup_stage INTEGER NOT NULL DEFAULT 0"))
    if "followup_notes" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN followup_notes TEXT NOT NULL DEFAULT ''"))
    if "last_contacted" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN last_contacted DATE"))
    if "priority_contact_count" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN priority_contact_count INTEGER NOT NULL DEFAULT 0"))
    if "social_interaction_count" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN social_interaction_count INTEGER NOT NULL DEFAULT 0"))
    if "social_followers" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN social_followers VARCHAR(120) NOT NULL DEFAULT ''"))
            conn.execute(text("UPDATE customers SET social_followers=CASE WHEN TRIM(COALESCE(name,'')) NOT IN ('','未命名','-') THEN name ELSE '' END, name=''"))
    if "additional_phones" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN additional_phones TEXT NOT NULL DEFAULT '[]'"))
    if "removed_phones" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN removed_phones TEXT NOT NULL DEFAULT '[]'"))
    if "source_2" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN source_2 VARCHAR(50) NOT NULL DEFAULT ''"))
    if "source_id_2" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN source_id_2 VARCHAR(120) NOT NULL DEFAULT ''"))
    if "source_3" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN source_3 VARCHAR(50) NOT NULL DEFAULT ''"))
    if "source_id_3" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE customers ADD COLUMN source_id_3 VARCHAR(120) NOT NULL DEFAULT ''"))
    interaction_columns={c["name"] for c in inspect(engine).get_columns("interactions")}
    if "deleted_at" not in interaction_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE interactions ADD COLUMN deleted_at TIMESTAMP"))
    quote_columns={c["name"] for c in inspect(engine).get_columns("quotes")}
    if "color" not in quote_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE quotes ADD COLUMN color VARCHAR(80) NOT NULL DEFAULT ''"))
    if engine.dialect.name == "sqlite":
        with engine.begin() as conn:
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_phone_unique_insert
                BEFORE INSERT ON customers
                WHEN EXISTS (SELECT 1 FROM customers WHERE phone_e164 = NEW.phone_e164)
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_phone_unique_update
                BEFORE UPDATE OF phone_e164 ON customers
                WHEN EXISTS (SELECT 1 FROM customers WHERE phone_e164 = NEW.phone_e164 AND id != NEW.id)
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_phone_unique_restore
                BEFORE UPDATE OF deleted_at ON customers
                WHEN NEW.deleted_at IS NULL AND EXISTS (SELECT 1 FROM customers WHERE phone_e164 = NEW.phone_e164 AND id != NEW.id)
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_extra_phone_unique_insert
                BEFORE INSERT ON customers
                WHEN EXISTS (
                  SELECT 1 FROM customers c, json_each(COALESCE(c.additional_phones,'[]')) p
                  WHERE json_extract(p.value,'$.phone_e164')=NEW.phone_e164
                ) OR EXISTS (
                  SELECT 1 FROM json_each(COALESCE(NEW.additional_phones,'[]')) np
                  JOIN customers c ON c.phone_e164=json_extract(np.value,'$.phone_e164')
                ) OR EXISTS (
                  SELECT 1 FROM json_each(COALESCE(NEW.additional_phones,'[]')) np
                  JOIN customers c ON EXISTS (SELECT 1 FROM json_each(COALESCE(c.additional_phones,'[]')) p
                    WHERE json_extract(p.value,'$.phone_e164')=json_extract(np.value,'$.phone_e164'))
                )
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_extra_phone_unique_update
                BEFORE UPDATE OF additional_phones ON customers
                WHEN EXISTS (
                  SELECT 1 FROM json_each(COALESCE(NEW.additional_phones,'[]')) np
                  JOIN customers c ON c.id!=NEW.id AND c.phone_e164=json_extract(np.value,'$.phone_e164')
                ) OR EXISTS (
                  SELECT 1 FROM json_each(COALESCE(NEW.additional_phones,'[]')) np
                  JOIN customers c ON c.id!=NEW.id AND EXISTS (SELECT 1 FROM json_each(COALESCE(c.additional_phones,'[]')) p
                    WHERE json_extract(p.value,'$.phone_e164')=json_extract(np.value,'$.phone_e164'))
                )
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_main_phone_unique_extra_update
                BEFORE UPDATE OF phone_e164 ON customers
                WHEN EXISTS (
                  SELECT 1 FROM customers c, json_each(COALESCE(c.additional_phones,'[]')) p
                  WHERE c.id!=NEW.id AND json_extract(p.value,'$.phone_e164')=NEW.phone_e164
                )
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_phone_unique_removed_insert
                BEFORE INSERT ON customers
                WHEN EXISTS (
                  SELECT 1 FROM customers c, json_each(COALESCE(c.removed_phones,'[]')) p
                  WHERE json_extract(p.value,'$.phone_e164')=NEW.phone_e164
                )
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_extra_phone_unique_removed_insert
                BEFORE INSERT ON customers
                WHEN EXISTS (
                  SELECT 1 FROM json_each(COALESCE(NEW.additional_phones,'[]')) np
                  JOIN customers c ON EXISTS (SELECT 1 FROM json_each(COALESCE(c.removed_phones,'[]')) p
                    WHERE json_extract(p.value,'$.phone_e164')=json_extract(np.value,'$.phone_e164'))
                )
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))
            conn.execute(text("""CREATE TRIGGER IF NOT EXISTS customers_phone_unique_removed_update
                BEFORE UPDATE OF phone_e164 ON customers
                WHEN EXISTS (
                  SELECT 1 FROM customers c, json_each(COALESCE(c.removed_phones,'[]')) p
                  WHERE c.id!=NEW.id AND json_extract(p.value,'$.phone_e164')=NEW.phone_e164
                )
                BEGIN SELECT RAISE(ABORT, 'customer phone must be unique'); END"""))

ensure_schema()

def unify_priority_memos_with_followups():
    # Preserve existing priority notes, dates, and deleted state while placing
    # them in the same timeline as ordinary customer followups.
    with engine.begin() as conn:
        conn.execute(text("UPDATE interactions SET channel='回访', result='重点客户备忘' WHERE channel='重点客户联系'"))
        conn.execute(text("UPDATE interactions SET result='重点客户备忘' WHERE channel='回访' AND result='重点客户回访'"))

unify_priority_memos_with_followups()
app = FastAPI(title="China Auto Export CRM", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
RESTORE_IN_PROGRESS=False
ACTIVE_HTTP_REQUESTS=0

@app.middleware("http")
async def block_requests_during_restore(request, call_next):
    global ACTIVE_HTTP_REQUESTS
    if RESTORE_IN_PROGRESS:
        return JSONResponse(status_code=503,content={"detail":"正在导入备份，请稍后重试"})
    ACTIVE_HTTP_REQUESTS+=1
    try:
        return await call_next(request)
    finally:
        ACTIVE_HTTP_REQUESTS-=1

def seed_admin():
    db = SessionLocal()
    try:
        if not db.query(User).filter_by(role="admin").first():
            db.add(User(username=os.getenv("ADMIN_USERNAME", "admin"),
                        password_hash=hash_password(os.getenv("ADMIN_PASSWORD", "ChangeMe123!")), role="admin"))
            db.commit()
    finally: db.close()
seed_admin()

class CustomerIn(BaseModel):
    name: str = ""
    social_followers: str = ""
    original_phone: str
    additional_phones: list[str] = Field(default_factory=list)
    phone_e164: str | None = None
    country: str = ""
    city: str = ""
    source: str = "手动录入"
    source_id: str = ""
    source_url: str = ""
    source_2: str = ""
    source_id_2: str = ""
    source_3: str = ""
    source_id_3: str = ""
    language: str = ""
    customer_type: str = "待分类"
    status: str = "待开发"
    notes: str = ""
    next_followup: date | None = None

class DemandIn(BaseModel):
    brand: str = ""
    model: str
    trim: str = ""
    quantity: int = Field(default=1, ge=1)
    budget_usd: float | None = None
    notes: str = ""

class QuoteIn(BaseModel):
    vehicle: str
    color: str = ""
    configuration: str = ""
    quantity: int = Field(default=1, ge=1)
    unit_price_usd: float = Field(gt=0)
    trade_term: str = "FOB"
    status: str = "草稿"
    valid_until: date | None = None
    notes: str = ""

class InteractionIn(BaseModel):
    channel: str = "WhatsApp"
    content: str
    result: str = ""
    next_action: str = ""

class FollowupIn(BaseModel):
    visit_number: int = Field(ge=1, le=4)
    notes: str = ""

class PriorityContactIn(BaseModel):
    notes: str = ""

class SocialInteractionIn(BaseModel):
    delta: int = Field(ge=-1, le=1)

class SocialInteractionIn(BaseModel):
    delta: int = Field(ge=-1, le=1)

def additional_phone_rows(value):
    if isinstance(value,str):
        try: value=json.loads(value or "[]")
        except (TypeError,ValueError): value=[]
    return value if isinstance(value,list) else []

def find_phone_owner(db,e164,exclude_id=None):
    query=db.query(Customer)
    if exclude_id is not None: query=query.filter(Customer.id!=exclude_id)
    for candidate in query.all():
        if candidate.phone_e164==e164: return candidate
        if any(str(item.get("phone_e164") or "")==e164 for item in additional_phone_rows(candidate.additional_phones) if isinstance(item,dict)):
            return candidate
        if any(str(item.get("phone_e164") or "")==e164 for item in additional_phone_rows(candidate.removed_phones) if isinstance(item,dict)):
            return candidate
    return None

def customer_out(c):
    is_virtual_phone=c.phone_e164.startswith("VIRTUAL-")
    return {"id":c.id,"customer_code":c.customer_code,"name":c.name,"social_followers":c.social_followers or "","original_phone":"虚拟号码" if is_virtual_phone else c.original_phone,
      "phone_e164":"虚拟号码" if is_virtual_phone else c.phone_e164,"additional_phones":additional_phone_rows(c.additional_phones),"is_virtual_phone":is_virtual_phone,"country":c.country,"country_code":c.country_code,"city":c.city,
      "source":c.source,"source_id":c.source_id,"source_url":c.source_url,"source_2":c.source_2 or "","source_id_2":c.source_id_2 or "","source_3":c.source_3 or "","source_id_3":c.source_id_3 or "","language":c.language,"customer_type":c.customer_type,
      "status":c.status,"followup_stage":c.followup_stage,"followup_notes":c.followup_notes,"priority_contact_count":c.priority_contact_count,
      "social_interaction_count":c.social_interaction_count,"notes":c.notes,"next_followup":str(c.next_followup) if c.next_followup else None,
      "last_contacted":str(c.last_contacted) if c.last_contacted else None,
      "created_at":c.created_at.isoformat()+"Z"}

@app.get("/api/health")
def health(): return {"status":"ok","app":"China Auto Export CRM"}

@app.post("/api/backup/full")
def backup_full(user=Depends(current_user)):
    try:
        return create_backup_bundle()
    except ValueError as exc:
        raise HTTPException(400,str(exc)) from exc
    except Exception as exc:
        logging.exception("Full CRM backup failed")
        raise HTTPException(500,"完整备份失败，请稍后重试") from exc

@app.post("/api/backup/restore")
async def restore_backup(file:UploadFile=File(...),db:Session=Depends(get_db),user=Depends(current_user)):
    global RESTORE_IN_PROGRESS
    if RESTORE_IN_PROGRESS: raise HTTPException(409,"已有一个备份导入正在进行")
    RESTORE_IN_PROGRESS=True
    staging_path=None; safety_backup=None; replaced=False
    try:
        if Path(file.filename or "").suffix.lower() not in {".db",".sqlite",".sqlite3"}:
            raise HTTPException(400,"请选择完整数据库备份文件（.db）")
        if engine.url.get_backend_name()!="sqlite" or not engine.url.database or engine.url.database==":memory:":
            raise HTTPException(400,"当前导入功能仅支持本地 SQLite 数据库")
        source_path=Path(engine.url.database).expanduser().resolve()
        source_path.parent.mkdir(parents=True,exist_ok=True)
        fd,staging_name=tempfile.mkstemp(prefix=".crm-restore-",suffix=".db",dir=str(source_path.parent))
        staging_path=Path(staging_name); os.chmod(staging_path,0o600)
        total_bytes=0; max_bytes=1024*1024*1024
        with os.fdopen(fd,"wb") as staged_file:
            while True:
                chunk=await file.read(1024*1024)
                if not chunk: break
                total_bytes+=len(chunk)
                if total_bytes>max_bytes: raise HTTPException(413,"备份文件超过 1 GB，无法导入")
                staged_file.write(chunk)
        if total_bytes==0: raise HTTPException(400,"备份文件为空")
        try:
            with closing(sqlite3.connect(str(staging_path),timeout=30)) as candidate:
                integrity=candidate.execute("PRAGMA integrity_check").fetchone()
                tables={row[0] for row in candidate.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                required={"users","customers","demands","quotes","interactions","activity_events"}
                if not integrity or integrity[0]!="ok": raise HTTPException(400,"数据库备份校验失败，文件可能已损坏")
                if not required.issubset(tables): raise HTTPException(400,"这不是完整的 CRM 数据库备份文件")
                duplicate_phones=candidate.execute("""SELECT COUNT(*) FROM (
                    SELECT phone_e164 FROM customers
                    WHERE phone_e164 IS NOT NULL AND phone_e164!='' AND phone_e164!='虚拟号码'
                      AND original_phone!='虚拟号码' AND phone_e164 NOT LIKE 'VIRTUAL-%'
                    GROUP BY phone_e164 HAVING COUNT(*)>1
                )""").fetchone()[0]
                if duplicate_phones: raise HTTPException(400,"备份中存在重复真实电话号码（包含回收站客户），请先清理后再恢复")
                if candidate.execute("SELECT count(*) FROM users WHERE role='admin' AND active=1").fetchone()[0]<1:
                    raise HTTPException(400,"备份中没有可用的管理员账号")
        except sqlite3.DatabaseError as exc:
            raise HTTPException(400,"无法读取该数据库备份文件") from exc
        while ACTIVE_HTTP_REQUESTS>1:
            await asyncio.sleep(0.1)
        db.close()
        safety_backup=create_backup_bundle()
        engine.dispose()
        for suffix in ("-wal","-shm"):
            Path(str(source_path)+suffix).unlink(missing_ok=True)
        os.replace(staging_path,source_path); staging_path=None; replaced=True
        ensure_schema()
        restored_admin_username=""
        with SessionLocal() as restored_db:
            for account in restored_db.query(User).all():
                account.session_version=int(account.session_version or 0)+1
                if account.role=="admin" and account.active and not restored_admin_username:
                    restored_admin_username=account.username
            restored_db.commit()
        post_restore_backup=None
        try: post_restore_backup=create_backup_bundle()
        except Exception: logging.exception("Post-restore backup bundle could not be saved")
        return {"restored":True,"admin_username":restored_admin_username,"safety_backup":safety_backup["database_filename"],
          "post_restore_backup":bool(post_restore_backup)}
    except HTTPException:
        raise
    except Exception as exc:
        if replaced and safety_backup:
            try:
                engine.dispose()
                old_path=backup_root()/safety_backup["database_relative_path"]
                shutil.copy2(old_path,Path(engine.url.database).expanduser().resolve())
                ensure_schema()
            except Exception: logging.exception("Could not roll back failed backup restore")
        logging.exception("CRM backup restore failed")
        raise HTTPException(500,"导入失败；当前数据已保留或已从导入前备份恢复") from exc
    finally:
        if staging_path: staging_path.unlink(missing_ok=True)
        RESTORE_IN_PROGRESS=False

MOBILE_PACKAGE_FORMAT="china-auto-crm-mobile-data"
MOBILE_PACKAGE_VERSION=1

def _mobile_value(value):
    if isinstance(value,datetime):
        if value.tzinfo: value=value.astimezone(timezone.utc)
        return value.isoformat().replace("+00:00","Z") if value.tzinfo else value.isoformat()+"Z"
    if isinstance(value,date): return value.isoformat()
    return value

def _mobile_rows(db,model):
    rows=db.query(model).order_by(model.id).all()
    return [{column.name:_mobile_value(getattr(row,column.name)) for column in model.__table__.columns} for row in rows]

def _mobile_package(db):
    data={"customers":_mobile_rows(db,Customer),"demands":_mobile_rows(db,Demand),"quotes":_mobile_rows(db,Quote),
      "interactions":_mobile_rows(db,Interaction),"activity_events":_mobile_rows(db,ActivityEvent)}
    return {"format":MOBILE_PACKAGE_FORMAT,"version":MOBILE_PACKAGE_VERSION,"created_at":datetime.now(timezone.utc).isoformat().replace("+00:00","Z"),
      "counts":{key:len(rows) for key,rows in data.items()},"data":data}

def _transfer_datetime(value):
    if not value: return None
    parsed=datetime.fromisoformat(str(value).replace("Z","+00:00"))
    return parsed.astimezone(timezone.utc).replace(tzinfo=None) if parsed.tzinfo else parsed

def _transfer_date(value):
    return date.fromisoformat(value) if value else None

@app.get("/api/backup/mobile")
def export_mobile_data(db:Session=Depends(get_db),user=Depends(current_user)):
    return _mobile_package(db)

@app.post("/api/backup/mobile")
def import_mobile_data(payload:dict,db:Session=Depends(get_db),user=Depends(current_user)):
    if payload.get("format")!=MOBILE_PACKAGE_FORMAT or payload.get("version")!=MOBILE_PACKAGE_VERSION:
        raise HTTPException(400,"数据包格式或版本不支持")
    data=payload.get("data")
    required={"customers","demands","quotes","interactions","activity_events"}
    if not isinstance(data,dict) or not required.issubset(data) or any(not isinstance(data.get(key),list) for key in required):
        raise HTTPException(400,"数据包内容不完整")
    if sum(len(data[key]) for key in required)>100000:
        raise HTTPException(413,"数据包记录数过多")
    try:
        customer_ids={int(row["id"]) for row in data["customers"]}
        customer_codes=[str(row["customer_code"]) for row in data["customers"]]
        if len(customer_ids)!=len(data["customers"]) or len(set(customer_codes))!=len(customer_codes): raise ValueError("客户编号重复")
        real_phones=[]
        for row in data["customers"]:
            phone=str(row.get("phone_e164") or "")
            virtual=bool(row.get("is_virtual_phone")) or phone.startswith("VIRTUAL-") or row.get("original_phone")=="虚拟号码"
            if not phone: raise ValueError("客户电话数据缺失")
            if not virtual: real_phones.append(phone)
            extras=row.get("additional_phones") or []
            if not isinstance(extras,list): raise ValueError("客户附加电话号码格式错误")
            for extra in extras:
                extra_phone=str(extra.get("phone_e164") or "") if isinstance(extra,dict) else str(extra or "")
                if not extra_phone: raise ValueError("客户附加电话号码缺失")
                real_phones.append(extra_phone)
            removed=row.get("removed_phones") or []
            if not isinstance(removed,list): raise ValueError("客户回收站电话号码格式错误")
            for extra in removed:
                extra_phone=str(extra.get("phone_e164") or "") if isinstance(extra,dict) else str(extra or "")
                if not extra_phone: raise ValueError("回收站电话号码缺失")
                real_phones.append(extra_phone)
        if len(real_phones)!=len(set(real_phones)): raise ValueError("数据包中有重复的真实电话号码")
        for key in ("demands","quotes","interactions","activity_events"):
            if any(int(row["customer_id"]) not in customer_ids for row in data[key]): raise ValueError("存在找不到客户的关联记录")
    except (KeyError,TypeError,ValueError) as exc:
        raise HTTPException(400,f"数据包校验失败：{exc}") from exc
    try:
        create_backup_bundle()
        for model in (ActivityEvent,Interaction,Quote,Demand,Customer): db.query(model).delete(synchronize_session=False)
        db.flush()
        customer_fields={column.name for column in Customer.__table__.columns}
        for source in data["customers"]:
            row={key:value for key,value in source.items() if key in customer_fields}
            row["id"]=int(source["id"]);row["owner_id"]=user.id
            virtual=bool(source.get("is_virtual_phone")) or str(source.get("phone_e164") or "").startswith("VIRTUAL-") or source.get("original_phone")=="虚拟号码"
            if virtual:
                row["original_phone"]="虚拟号码"
                if not str(row.get("phone_e164") or "").startswith("VIRTUAL-"): row["phone_e164"]=f"VIRTUAL-{secrets.token_hex(12).upper()}"
            for field in ("created_at","deleted_at"): row[field]=_transfer_datetime(row.get(field))
            for field in ("next_followup","last_contacted"): row[field]=_transfer_date(row.get(field))
            db.add(Customer(**row))
        specs=((Demand,"demands",("created_at",)),(Quote,"quotes",("created_at",),("valid_until",)),
          (Interaction,"interactions",("created_at","deleted_at")),(ActivityEvent,"activity_events",("created_at",)))
        for model,key,*date_groups in specs:
            fields={column.name for column in model.__table__.columns}
            for source in data[key]:
                row={name:value for name,value in source.items() if name in fields}
                row["id"]=int(source["id"])
                if model is ActivityEvent: row["user_id"]=user.id
                for group in date_groups:
                    for field in group: row[field]=_transfer_datetime(row.get(field)) if field in {"created_at","deleted_at"} else _transfer_date(row.get(field))
                db.add(model(**row))
        db.commit()
        return {"imported":True,"counts":{key:len(data[key]) for key in required}}
    except Exception as exc:
        db.rollback();logging.exception("Mobile data package import failed")
        raise HTTPException(400,"导入失败，当前本地数据未更改；请检查数据包或恢复自动生成的导入前备份") from exc

@app.get("/api/phone-detect")
def phone_detect(phone:str="", user=Depends(current_user)):
    return detect_country_hint(phone)

@app.post("/api/login")
def login(data: dict, db: Session=Depends(get_db)):
    user=db.query(User).filter_by(username=data.get("username","")).first()
    if not user or not verify_password(data.get("password",""), user.password_hash):
        raise HTTPException(401,"用户名或密码错误")
    return {"access_token":create_token(user),"token_type":"bearer","username":user.username,"role":user.role}

@app.get("/api/me")
def me(user=Depends(current_user)): return {"id":user.id,"username":user.username,"role":user.role}

@app.post("/api/change-password")
def change_password(data: dict, db: Session=Depends(get_db), user=Depends(current_user)):
    current_password=data.get("current_password") or ""
    new_password=data.get("new_password") or ""
    if not verify_password(current_password, user.password_hash):
        raise HTTPException(400,"当前密码不正确")
    if len(new_password)<12:
        raise HTTPException(400,"新密码至少需要 12 位")
    if new_password==current_password:
        raise HTTPException(400,"新密码不能与当前密码相同")
    user.password_hash=hash_password(new_password)
    user.session_version=int(user.session_version or 0)+1
    db.commit()
    return {"message":"密码已修改，请使用新密码重新登录"}

@app.post("/api/users")
def add_user(data: dict, db: Session=Depends(get_db), admin=Depends(admin_user)):
    username=(data.get("username") or "").strip(); password=data.get("password") or ""
    if len(username)<3 or len(password)<10: raise HTTPException(400,"用户名至少3位，密码至少10位")
    if db.query(User).filter_by(username=username).first(): raise HTTPException(409,"用户名已存在")
    u=User(username=username,password_hash=hash_password(password),role=data.get("role","sales"))
    db.add(u); db.commit(); return {"id":u.id,"username":u.username,"role":u.role}

@app.get("/api/customers")
def customers(q: str="", status: str="", country: str="", db: Session=Depends(get_db), user=Depends(current_user)):
    query=db.query(Customer).filter(Customer.deleted_at==None)
    if q: query=query.filter((Customer.name.ilike(f"%{q}%")) | (Customer.phone_e164.ilike(f"%{q}%")) | (Customer.customer_code.ilike(f"%{q}%")))
    if status: query=query.filter(Customer.status==status)
    if country: query=query.filter(Customer.country==country)
    rows=query.order_by(Customer.id).limit(1000).all()
    counts={}
    if rows:
        counts=dict(db.query(Interaction.customer_id,func.count(Interaction.id)).filter(
          Interaction.customer_id.in_([c.id for c in rows]),Interaction.deleted_at==None,
          Interaction.channel=="回访").group_by(Interaction.customer_id).all())
    result=[]
    for c in rows:
        item=customer_out(c)
        item["followup_record_count"]=counts.get(c.id,0)
        item["priority_contact_count"]=counts.get(c.id,0)
        result.append(item)
    return result

@app.post("/api/customers")
def create_customer(data: CustomerIn, db: Session=Depends(get_db), user=Depends(current_user)):
    virtual_phone=data.original_phone.strip()=="虚拟号码"
    p={"phone_e164":"","country":"","country_code":""} if virtual_phone else normalize_phone(data.phone_e164 or data.original_phone)
    phone=f"VIRTUAL-{secrets.token_hex(12).upper()}" if virtual_phone else p["phone_e164"]
    if not phone: raise HTTPException(400,"无法识别号码。请填写带国家代码的号码，例如 +77076160777，或点击一键虚拟号码")
    existing=find_phone_owner(db,phone)
    if existing:
        location="回收站" if existing.deleted_at else "客户列表"
        raise HTTPException(409, f"号码已存在于{location}，客户编号：{existing.customer_code}")
    additional_phones=[]
    seen_phones={phone}
    for raw_extra in data.additional_phones:
        raw_extra=str(raw_extra or "").strip()
        if not raw_extra: continue
        normalized=normalize_phone(raw_extra)
        extra_e164=normalized["phone_e164"]
        if not extra_e164: raise HTTPException(400,f"无法识别附加电话号码：{raw_extra}。请填写带国家区号的号码")
        if extra_e164 in seen_phones: raise HTTPException(409,"同一客户的电话号码重复，请检查主号码和附加号码")
        owner=find_phone_owner(db,extra_e164)
        if owner:
            location="回收站" if owner.deleted_at else "客户列表"
            raise HTTPException(409,f"附加号码已存在于{location}，客户编号：{owner.customer_code}")
        seen_phones.add(extra_e164)
        additional_phones.append({"id":secrets.token_hex(8),"original_phone":raw_extra,"phone_e164":extra_e164})
    c=Customer(customer_code=f"TMP{secrets.token_hex(8)}",name=data.name.strip(),social_followers=data.social_followers.strip(),original_phone="虚拟号码" if virtual_phone else data.original_phone,
      phone_e164=phone,additional_phones=additional_phones,country=data.country or p["country"] or "待核实",country_code=p["country_code"],city=data.city,
      source=data.source,source_id=data.source_id,source_url=data.source_url,source_2=data.source_2,source_id_2=data.source_id_2,source_3=data.source_3,source_id_3=data.source_id_3,language=data.language,customer_type=data.customer_type,
      status=data.status,notes=data.notes,next_followup=data.next_followup,owner_id=user.id)
    db.add(c)
    try:
        db.flush(); c.customer_code=f"CA{c.id:05d}"; db.commit(); db.refresh(c); return customer_out(c)
    except IntegrityError as exc:
        db.rollback(); raise HTTPException(409,"该电话号码已被其他客户占用（包含回收站客户）") from exc

@app.patch("/api/customers/{cid}")
def update_customer(cid:int, data:dict, db:Session=Depends(get_db), user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,"客户不存在")
    previous_status=c.status
    new_phone=str(data.get("original_phone") or "").strip()
    if new_phone:
        if not c.phone_e164.startswith("VIRTUAL-"):
            raise HTTPException(400,"真实电话号码登记后不可修改")
        p=normalize_phone(new_phone)
        if not p["phone_e164"]: raise HTTPException(400,"无法识别号码，请填写带国家代码的号码")
        if any(str(item.get("phone_e164") or "")==p["phone_e164"] for item in additional_phone_rows(c.additional_phones) if isinstance(item,dict)):
            raise HTTPException(409,"该电话号码已登记为此客户的附加号码")
        existing=find_phone_owner(db,p["phone_e164"],exclude_id=cid)
        if existing: raise HTTPException(409,f"号码已存在，客户编号：{existing.customer_code}")
        c.original_phone=new_phone
        c.phone_e164=p["phone_e164"]
        c.country_code=p["country_code"]
        if not c.country or c.country=="待核实": c.country=p["country"]
    if "additional_phones" in data:
        raw_phones=data.get("additional_phones")
        if not isinstance(raw_phones,list): raise HTTPException(400,"附加电话号码格式不正确")
        previous_active=additional_phone_rows(c.additional_phones)
        previous_removed=additional_phone_rows(c.removed_phones)
        active_by_number={str(item.get("phone_e164") or ""):item for item in previous_active if isinstance(item,dict)}
        removed_by_number={str(item.get("phone_e164") or ""):item for item in previous_removed if isinstance(item,dict)}
        normalized_phones=[]; retained_numbers=set(); seen_phones={c.phone_e164}
        for raw_extra in raw_phones:
            raw_extra=str(raw_extra or "").strip()
            if not raw_extra: continue
            normalized=normalize_phone(raw_extra); extra_e164=normalized["phone_e164"]
            if not extra_e164: raise HTTPException(400,f"无法识别附加电话号码：{raw_extra}。请填写带国家区号的号码")
            if extra_e164 in seen_phones: raise HTTPException(409,"客户的主号码和附加号码不能重复")
            owner=find_phone_owner(db,extra_e164,exclude_id=cid)
            if owner:
                location="回收站" if owner.deleted_at else "客户列表"
                raise HTTPException(409,f"附加号码已存在于{location}，客户编号：{owner.customer_code}")
            prior=active_by_number.get(extra_e164) or removed_by_number.get(extra_e164) or {}
            seen_phones.add(extra_e164)
            retained_numbers.add(extra_e164)
            normalized_phones.append({"id":prior.get("id") or secrets.token_hex(8),"original_phone":raw_extra,"phone_e164":extra_e164})
        now=datetime.utcnow().isoformat()+"Z"
        removed_phones=[item for item in previous_removed if isinstance(item,dict) and str(item.get("phone_e164") or "") not in retained_numbers]
        for item in previous_active:
            if not isinstance(item,dict): continue
            number=str(item.get("phone_e164") or "")
            if number and number not in retained_numbers:
                removed_phones.append({**item,"deleted_at":now})
        c.additional_phones=normalized_phones
        c.removed_phones=removed_phones
    allowed={"name","social_followers","country","city","source","source_id","source_url","source_2","source_id_2","source_3","source_id_3","language","customer_type","status","notes","next_followup"}
    contact_statuses={"已联系","已回复","意向客户","重点客户","老客户"}
    if data.get("status") in contact_statuses and data.get("status")!=c.status:
        c.last_contacted=datetime.now(ZoneInfo("Asia/Shanghai")).date()
    for k,v in data.items():
        if k in allowed:
            if k=="next_followup" and isinstance(v,str):
                try: v=date.fromisoformat(v) if v else None
                except ValueError: raise HTTPException(400,"下次跟进日期格式无效")
            setattr(c,k,v)
    if c.status=="重点客户":
        c.priority_contact_count=db.query(func.count(Interaction.id)).filter(
          Interaction.customer_id==c.id,Interaction.deleted_at==None,
          Interaction.channel=="回访").scalar() or 0
    if previous_status=="待开发" and c.status=="已联系":
        db.add(ActivityEvent(customer_id=c.id,user_id=user.id,event_type="status_contact"))
    try:
        db.commit(); db.refresh(c); return customer_out(c)
    except Exception:
        db.rollback()
        raise

@app.delete("/api/customers/{cid}")
def delete_customer(cid:int, db:Session=Depends(get_db), user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,"客户不存在")
    if c.deleted_at:
        db.query(ActivityEvent).filter(ActivityEvent.customer_id==cid).delete(synchronize_session=False)
        db.delete(c); db.commit()
        return {"ok":True,"deleted_id":cid,"permanent":True}
    c.deleted_at=datetime.utcnow(); db.commit()
    return {"ok":True,"deleted_id":cid,"permanent":False}

@app.get("/api/customers-trash")
def customers_trash(db:Session=Depends(get_db), user=Depends(current_user)):
    rows=db.query(Customer).filter(Customer.deleted_at!=None).order_by(Customer.deleted_at.desc()).all()
    return [{**customer_out(c),"deleted_at":c.deleted_at.isoformat()+"Z"} for c in rows]

@app.get("/api/customer-phones-trash")
def customer_phones_trash(db:Session=Depends(get_db), user=Depends(current_user)):
    result=[]
    for c in db.query(Customer).order_by(Customer.id).all():
        for item in additional_phone_rows(c.removed_phones):
            if not isinstance(item,dict): continue
            result.append({"id":item.get("id"),"customer_id":c.id,"customer_code":c.customer_code,
              "customer_name":c.name,"phone":item.get("original_phone") or item.get("phone_e164") or "",
              "deleted_at":item.get("deleted_at") or ""})
    result.sort(key=lambda item:item.get("deleted_at") or "",reverse=True)
    return result

@app.post("/api/customer-phones/{cid}/{phone_id}/restore")
def restore_customer_phone(cid:int,phone_id:str,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,"客户不存在")
    removed=additional_phone_rows(c.removed_phones)
    target=next((item for item in removed if isinstance(item,dict) and str(item.get("id") or "")==phone_id),None)
    if not target: raise HTTPException(404,"回收站中没有该电话号码")
    number=str(target.get("phone_e164") or "")
    if not number: raise HTTPException(400,"电话号码数据无效")
    if number==c.phone_e164 or any(isinstance(item,dict) and str(item.get("phone_e164") or "")==number for item in additional_phone_rows(c.additional_phones)):
        raise HTTPException(409,"该客户已经有这个电话号码")
    owner=find_phone_owner(db,number,exclude_id=cid)
    if owner: raise HTTPException(409,f"电话号码已被客户 {owner.customer_code} 占用，无法恢复")
    c.additional_phones=[*additional_phone_rows(c.additional_phones),{k:v for k,v in target.items() if k!="deleted_at"}]
    c.removed_phones=[item for item in removed if not (isinstance(item,dict) and str(item.get("id") or "")==phone_id)]
    db.commit()
    return {"ok":True,"restored_id":phone_id}

@app.delete("/api/customer-phones/{cid}/{phone_id}")
def permanently_delete_customer_phone(cid:int,phone_id:str,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,"客户不存在")
    removed=additional_phone_rows(c.removed_phones)
    kept=[item for item in removed if not (isinstance(item,dict) and str(item.get("id") or "")==phone_id)]
    if len(kept)==len(removed): raise HTTPException(404,"回收站中没有该电话号码")
    c.removed_phones=kept
    db.commit()
    return {"ok":True,"deleted_id":phone_id,"permanent":True}

@app.post("/api/customers/{cid}/restore")
def restore_customer(cid:int, db:Session=Depends(get_db), user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c or not c.deleted_at: raise HTTPException(404,"回收站中没有该客户")
    phone_values=[c.phone_e164]+[str(item.get("phone_e164") or "") for item in additional_phone_rows(c.additional_phones) if isinstance(item,dict)]
    for phone in phone_values:
        existing=find_phone_owner(db,phone,exclude_id=cid)
        if existing: raise HTTPException(409,f"电话号码已存在，客户编号：{existing.customer_code}；回收站客户也参与查重")
    c.deleted_at=None
    try: db.commit()
    except IntegrityError as exc:
        db.rollback(); raise HTTPException(409,"号码已被其他客户占用，无法恢复") from exc
    return {"ok":True,"restored_id":cid}

@app.post("/api/customers/{cid}/demands")
def add_demand(cid:int,data:DemandIn,db:Session=Depends(get_db),user=Depends(current_user)):
    if not db.get(Customer,cid): raise HTTPException(404,"客户不存在")
    d=Demand(customer_id=cid,**data.model_dump()); db.add(d); db.commit(); db.refresh(d)
    return {"id":d.id,**data.model_dump()}

@app.get("/api/customers/{cid}/demands")
def list_demands(cid:int,db:Session=Depends(get_db),user=Depends(current_user)):
    return [{"id":d.id,"brand":d.brand,"model":d.model,"trim":d.trim,"quantity":d.quantity,"budget_usd":d.budget_usd,"notes":d.notes} for d in db.query(Demand).filter_by(customer_id=cid).all()]

@app.post("/api/customers/{cid}/quotes")
def add_quote(cid:int,data:QuoteIn,db:Session=Depends(get_db),user=Depends(current_user)):
    if not db.get(Customer,cid): raise HTTPException(404,"客户不存在")
    q=Quote(customer_id=cid,quote_no=f"Q{datetime.utcnow():%y%m%d}-{secrets.token_hex(2).upper()}",**data.model_dump())
    db.add(q); db.commit(); db.refresh(q)
    return {"id":q.id,"quote_no":q.quote_no,"vehicle":q.vehicle,"color":q.color,"quantity":q.quantity,"unit_price_usd":q.unit_price_usd,"total_usd":q.quantity*q.unit_price_usd,"status":q.status}

@app.get("/api/quotes")
def list_quotes(db:Session=Depends(get_db),user=Depends(current_user)):
    return [{"id":q.id,"quote_no":q.quote_no,"customer_id":q.customer_id,"customer_name":q.customer.name,"customer_phone":"虚拟号码" if q.customer.phone_e164.startswith("VIRTUAL-") else q.customer.phone_e164,"customer_is_virtual":q.customer.phone_e164.startswith("VIRTUAL-"),
      "vehicle":q.vehicle,"configuration":q.configuration,"quantity":q.quantity,"unit_price_usd":q.unit_price_usd,
      "total_usd":q.quantity*q.unit_price_usd,"color":q.color,"trade_term":q.trade_term,"status":q.status,
      "valid_until":str(q.valid_until) if q.valid_until else None,"notes":q.notes,
      "created_at":q.created_at.isoformat()+"Z"} for q in db.query(Quote).order_by(Quote.created_at.desc()).all()]

@app.post("/api/customers/{cid}/interactions")
def add_interaction(cid:int,data:InteractionIn,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,"客户不存在")
    db.add(Interaction(customer_id=cid,**data.model_dump()))
    db.commit(); return {"ok":True}

@app.post("/api/customers/{cid}/followup")
def record_followup(cid:int,data:FollowupIn,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c or c.deleted_at: raise HTTPException(404,"客户不存在")
    labels={1:"一次回访",2:"二次回访",3:"三次回访",4:"多次回访"}
    c.followup_stage=data.visit_number
    c.followup_notes=data.notes.strip()
    detail=c.followup_notes or "无备注"
    db.add(Interaction(customer_id=cid,channel="回访",content=f"{labels[data.visit_number]}：{detail}",result=labels[data.visit_number],next_action=""))
    db.commit(); db.refresh(c)
    return customer_out(c)

@app.get("/api/customers/{cid}/followups")
def list_customer_followups(cid:int,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c or c.deleted_at: raise HTTPException(404,"客户不存在")
    rows=db.query(Interaction).filter(Interaction.customer_id==cid,Interaction.channel=="回访",
      Interaction.deleted_at==None).order_by(Interaction.created_at.desc(),Interaction.id.desc()).all()
    result=[]
    for row in rows:
        content=row.content or ""
        prefix=(row.result or "")+"："
        if content.startswith(prefix): content=content[len(prefix):]
        if row.result=="重点客户备忘" and content.startswith("第"):
            for marker in ("次联系：","条备忘："):
                if marker in content: content=content.split(marker,1)[1]; break
        result.append({"id":row.id,"visit_label":row.result or "回访记录","content":content,"created_at":row.created_at.isoformat()+"Z"})
    return result

def _priority_memo_content(row):
    content=row.content or ""
    if content.startswith("第"):
        for marker in ("次联系：","条备忘："):
            if marker in content: return content.split(marker,1)[1]
    return content

def _priority_memo_count(db,cid):
    return db.query(func.count(Interaction.id)).filter(Interaction.customer_id==cid,Interaction.deleted_at==None,
      Interaction.channel=="回访").scalar() or 0

@app.post("/api/customers/{cid}/priority-contact")
def record_priority_contact(cid:int,data:PriorityContactIn,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c or c.deleted_at: raise HTTPException(404,"客户不存在")
    detail=data.notes.strip() or "无备注"
    c.priority_contact_count=_priority_memo_count(db,cid)+1
    c.last_contacted=datetime.now(ZoneInfo("Asia/Shanghai")).date()
    db.add(Interaction(customer_id=cid,channel="回访",content=f"重点客户备忘：{detail}",result="重点客户备忘",next_action=""))
    db.commit(); db.refresh(c)
    return customer_out(c)

@app.get("/api/customers/{cid}/priority-contacts")
def list_priority_contacts(cid:int,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c or c.deleted_at: raise HTTPException(404,"客户不存在")
    rows=db.query(Interaction).filter(Interaction.customer_id==cid,Interaction.channel=="回访",Interaction.result=="重点客户备忘",Interaction.deleted_at==None).order_by(Interaction.created_at.desc(),Interaction.id.desc()).all()
    return [{"id":row.id,"content":_priority_memo_content(row),"created_at":row.created_at.isoformat()+"Z"} for row in rows]

@app.patch("/api/customers/{cid}/priority-contacts/{interaction_id}")
def edit_priority_contact(cid:int,interaction_id:int,data:PriorityContactIn,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c or c.deleted_at: raise HTTPException(404,"客户不存在")
    row=db.query(Interaction).filter(Interaction.id==interaction_id,Interaction.customer_id==cid,
      Interaction.channel=="回访",Interaction.result=="重点客户备忘",Interaction.deleted_at==None).first()
    if not row: raise HTTPException(404,"回访备忘录不存在")
    row.content=data.notes.strip() or "无备注"
    row.result="重点客户备忘"
    db.commit()
    return {"ok":True}

@app.delete("/api/customers/{cid}/priority-contacts/{interaction_id}")
def delete_priority_contact(cid:int,interaction_id:int,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c or c.deleted_at: raise HTTPException(404,"客户不存在")
    row=db.query(Interaction).filter(Interaction.id==interaction_id,Interaction.customer_id==cid,
      Interaction.channel=="回访",Interaction.deleted_at==None).first()
    if not row: raise HTTPException(404,"回访记录不存在")
    row.deleted_at=datetime.utcnow(); db.flush()
    c.priority_contact_count=_priority_memo_count(db,cid)
    db.commit()
    return {"ok":True,"priority_contact_count":c.priority_contact_count}

@app.post("/api/customers/{cid}/social-interaction")
def change_social_interaction(cid:int,data:SocialInteractionIn,db:Session=Depends(get_db),user=Depends(current_user)):
    c=db.get(Customer,cid)
    if not c or c.deleted_at: raise HTTPException(404,"客户不存在")
    if data.delta not in (-1,1): raise HTTPException(400,"互动次数只能增加或减少 1")
    c.social_interaction_count=max(0,(c.social_interaction_count or 0)+data.delta)
    if data.delta==1:
        db.add(ActivityEvent(customer_id=c.id,user_id=user.id,event_type="social_interaction"))
    else:
        now_bj=datetime.now(ZoneInfo("Asia/Shanghai"))
        day_start_utc=now_bj.replace(hour=0,minute=0,second=0,microsecond=0).astimezone(timezone.utc).replace(tzinfo=None)
        latest=db.query(ActivityEvent).filter(ActivityEvent.customer_id==c.id,ActivityEvent.event_type=="social_interaction",ActivityEvent.created_at>=day_start_utc).order_by(ActivityEvent.created_at.desc(),ActivityEvent.id.desc()).first()
        if latest: db.delete(latest)
    db.commit(); db.refresh(c)
    return {"id":c.id,"social_interaction_count":c.social_interaction_count}

@app.get("/api/priority-contacts-trash")
def priority_contacts_trash(db:Session=Depends(get_db),user=Depends(current_user)):
    rows=db.query(Interaction).filter(Interaction.channel=="回访",Interaction.deleted_at!=None).order_by(Interaction.deleted_at.desc()).all()
    return [{"id":row.id,"customer_id":row.customer_id,"customer_code":row.customer.customer_code,"customer_name":row.customer.name,
      "content":_priority_memo_content(row),"created_at":row.created_at.isoformat()+"Z","deleted_at":row.deleted_at.isoformat()+"Z"} for row in rows]

@app.post("/api/priority-contacts/{interaction_id}/restore")
def restore_priority_contact(interaction_id:int,db:Session=Depends(get_db),user=Depends(current_user)):
    row=db.query(Interaction).filter(Interaction.id==interaction_id,Interaction.channel=="回访",Interaction.deleted_at!=None).first()
    if not row: raise HTTPException(404,"回收站中没有该回访备忘录")
    row.deleted_at=None; db.flush()
    c=db.get(Customer,row.customer_id)
    if c: c.priority_contact_count=_priority_memo_count(db,c.id)
    db.commit()
    return {"ok":True}

@app.delete("/api/priority-contacts/{interaction_id}")
def permanently_delete_followup(interaction_id:int,db:Session=Depends(get_db),user=Depends(current_user)):
    row=db.query(Interaction).filter(Interaction.id==interaction_id,Interaction.channel=="回访",Interaction.deleted_at!=None).first()
    if not row: raise HTTPException(404,"回收站中没有该回访记录")
    db.delete(row)
    db.commit()
    return {"ok":True,"deleted_id":interaction_id,"permanent":True}

@app.get("/api/reminders")
def reminders(db:Session=Depends(get_db),user=Depends(current_user)):
    today=date.today()
    rows=db.query(Customer).filter(Customer.deleted_at==None,Customer.next_followup!=None,Customer.next_followup<=today).order_by(Customer.next_followup).all()
    return [customer_out(c) for c in rows]

@app.get("/api/dashboard")
def dashboard(db:Session=Depends(get_db),user=Depends(current_user)):
    active=Customer.deleted_at==None
    total=db.query(func.count(Customer.id)).filter(active).scalar() or 0
    by_status=db.query(Customer.status,func.count(Customer.id)).filter(active).group_by(Customer.status).all()
    by_country=db.query(Customer.country,func.count(Customer.id)).filter(active).group_by(Customer.country).order_by(func.count(Customer.id).desc(),Customer.country.asc()).all()
    now_bj=datetime.now(ZoneInfo("Asia/Shanghai")); today=now_bj.date()
    first_created=db.query(func.min(Customer.created_at)).scalar()
    first_day=_beijing_datetime(first_created).date() if first_created else today
    day_keys=[first_day+timedelta(days=i) for i in range((today-first_day).days+1)]
    start_bj=datetime.combine(day_keys[0],datetime.min.time(),tzinfo=ZoneInfo("Asia/Shanghai"))
    start_utc=start_bj.astimezone(timezone.utc).replace(tzinfo=None)
    daily={d:{"date":str(d),"new_customers":0,"social_customers":set(),"first_contact_customers":set(),"followup_records":0} for d in day_keys}
    for c in db.query(Customer).filter(Customer.created_at>=start_utc).all():
        d=_beijing_datetime(c.created_at).date()
        if d in daily: daily[d]["new_customers"]+=1
    events=db.query(ActivityEvent).filter(ActivityEvent.created_at>=start_utc).all()
    for event in events:
        d=_beijing_datetime(event.created_at).date()
        if d not in daily: continue
        if event.event_type=="social_interaction":
            daily[d]["social_customers"].add(event.customer_id)
        elif event.event_type=="status_contact": daily[d]["first_contact_customers"].add(event.customer_id)
    followups=db.query(Interaction).filter(or_(Interaction.channel=="回访",(Interaction.channel=="重点客户联系")&(Interaction.result=="重点客户备忘")),Interaction.deleted_at==None,Interaction.created_at>=start_utc).all()
    for item in followups:
        d=_beijing_datetime(item.created_at).date()
        if d in daily: daily[d]["followup_records"]+=1
    rows=[{"date":item["date"],"new_customers":item["new_customers"],"social_customers":len(item["social_customers"]),"first_contact_customers":len(item["first_contact_customers"]),"followup_records":item["followup_records"]} for item in daily.values()]
    today_row=rows[-1]
    return {"total_customers":total,"today_new_customers":today_row["new_customers"],"today_social_customers":today_row["social_customers"],
      "today_first_contacts":today_row["first_contact_customers"],"today_followup_records":today_row["followup_records"],"daily_activity":list(reversed(rows)),
      "by_status":[{"name":n,"value":v} for n,v in by_status],"by_country":[{"name":n,"country_code":standard_country_code(n),"value":v} for n,v in by_country]}

def _beijing_datetime(value):
    if not value: return None
    if value.tzinfo is None: value=value.replace(tzinfo=timezone.utc)
    return value.astimezone(ZoneInfo("Asia/Shanghai")).replace(tzinfo=None)

def _backup_sheet(wb, title, headers, rows, widths=None):
    ws=wb.create_sheet(title)
    ws.append(headers)
    header_fill=PatternFill("solid",fgColor="0B2A78")
    for cell in ws[1]:
        cell.font=Font(color="FFFFFF",bold=True)
        cell.fill=header_fill
        cell.alignment=Alignment(horizontal="center",vertical="center")
    for row in rows: ws.append(row)
    ws.freeze_panes="A2"
    ws.auto_filter.ref=ws.dimensions
    ws.row_dimensions[1].height=24
    for column,width in enumerate(widths or [16]*len(headers),1): ws.column_dimensions[ws.cell(1,column).column_letter].width=width
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.alignment=Alignment(vertical="top",wrap_text=True)
            if isinstance(cell.value,datetime): cell.number_format="yyyy-mm-dd hh:mm:ss"
            elif isinstance(cell.value,date): cell.number_format="yyyy-mm-dd"
    return ws

def build_customer_backup(db:Session):
    active=db.query(Customer).filter(Customer.deleted_at==None).order_by(Customer.id).all()
    deleted=db.query(Customer).filter(Customer.deleted_at!=None).order_by(Customer.deleted_at.desc()).all()
    customers=active+deleted
    customer_headers=["序号","专属编号","客户姓名","社媒粉丝数量","原始电话","标准电话","其他电话号码","回收站电话号码（系统数据）","国家","国家区号","城市","来源","来源ID/社媒链接","来源链接","第二社媒平台","第二社媒账号ID/链接","第三社媒平台","第三社媒账号ID/链接","社媒互动次数","沟通语言","客户类型","客户状态","回访阶段","回访记录","重点客户联系次数","下次跟进日期","最后联系日期","备注","添加时间","删除时间","系统电话标识（导入用）"]
    def customer_row(c,index):
        phone="虚拟号码" if c.phone_e164.startswith("VIRTUAL-") else c.phone_e164
        extra_phones="\n".join(str(item.get("phone_e164") or item.get("original_phone") or "") for item in additional_phone_rows(c.additional_phones) if isinstance(item,dict))
        removed_phones=json.dumps(additional_phone_rows(c.removed_phones),ensure_ascii=False,separators=(",",":"))
        return [index,c.customer_code,c.name,c.social_followers,phone,phone,extra_phones,removed_phones,c.country,c.country_code,c.city,c.source,c.source_id,c.source_url,c.source_2,c.source_id_2,c.source_3,c.source_id_3,c.social_interaction_count,c.language,c.customer_type,c.status,c.followup_stage,c.followup_notes,c.priority_contact_count,c.next_followup,c.last_contacted,c.notes,_beijing_datetime(c.created_at),_beijing_datetime(c.deleted_at),c.phone_e164]
    wb=Workbook(); wb.remove(wb.active)
    widths=[8,15,20,16,18,18,22,36,13,11,14,14,22,22,16,24,16,24,14,12,14,13,11,25,16,15,15,30,20,20,24]
    active_ws=_backup_sheet(wb,"正常客户",customer_headers,[customer_row(c,i) for i,c in enumerate(active,1)],widths)
    deleted_ws=_backup_sheet(wb,"客户回收站",customer_headers,[customer_row(c,i) for i,c in enumerate(deleted,1)],widths)
    active_ws.column_dimensions["AE"].hidden=True; deleted_ws.column_dimensions["AE"].hidden=True
    followups=[c for c in active if c.next_followup]
    today=datetime.now(ZoneInfo("Asia/Shanghai")).date()
    _backup_sheet(wb,"跟进提醒",["专属编号","客户姓名","标准电话","国家","城市","客户状态","下次跟进日期","提醒状态","备注"],
      [[c.customer_code,c.name,"虚拟号码" if c.phone_e164.startswith("VIRTUAL-") else c.phone_e164,c.country,c.city,c.status,c.next_followup,"已到期" if c.next_followup<=today else "待跟进",c.notes] for c in sorted(followups,key=lambda x:x.next_followup)],
      [15,20,18,13,14,13,15,12,30])
    demands=db.query(Demand).order_by(Demand.id).all()
    _backup_sheet(wb,"客户需求",["需求ID","专属编号","客户姓名","品牌","车型","配置","数量","预算USD","备注","添加时间"],
      [[d.id,d.customer.customer_code,d.customer.name,d.brand,d.model,d.trim,d.quantity,d.budget_usd,d.notes,_beijing_datetime(d.created_at)] for d in demands],
      [10,15,20,14,18,18,8,14,30,20])
    quotes=db.query(Quote).order_by(Quote.id).all()
    _backup_sheet(wb,"报价记录",["报价ID","报价编号","专属编号","客户姓名","车型","颜色","配置","数量","单价USD","总价USD","贸易术语","状态","备注","添加时间"],
      [[q.id,q.quote_no,q.customer.customer_code,q.customer.name,q.vehicle,q.color,q.configuration,q.quantity,q.unit_price_usd,q.quantity*q.unit_price_usd,q.trade_term,q.status,q.notes,_beijing_datetime(q.created_at)] for q in quotes],
      [10,18,15,20,20,18,8,14,14,12,12,13,30,20])
    interactions=db.query(Interaction).order_by(Interaction.id).all()
    _backup_sheet(wb,"沟通记录",["记录ID","专属编号","客户姓名","沟通渠道","沟通内容","沟通结果","下一步行动","添加时间","删除时间"],
      [[i.id,i.customer.customer_code,i.customer.name,i.channel,i.content,i.result,i.next_action,_beijing_datetime(i.created_at),_beijing_datetime(i.deleted_at)] for i in interactions],
      [10,15,20,14,35,20,30,20,20])
    customer_by_id={c.id:c for c in db.query(Customer).all()}
    activity_events=db.query(ActivityEvent).order_by(ActivityEvent.id).all()
    _backup_sheet(wb,"每日操作记录",["事件ID","专属编号","客户姓名","操作类型","操作时间"],
      [[event.id,customer_by_id[event.customer_id].customer_code if event.customer_id in customer_by_id else "",customer_by_id[event.customer_id].name if event.customer_id in customer_by_id else "",event.event_type,_beijing_datetime(event.created_at)] for event in activity_events],
      [10,15,20,24,20])
    output=BytesIO(); wb.save(output); output.seek(0)
    return output

BACKUP_FOLDER_NAME="China Auto Export CRM 备份"
BACKUP_INTERVAL_SECONDS=24*60*60
BACKUP_CHECK_SECONDS=30*60
BACKUP_RETENTION_DAYS=15
BACKUP_LOCK=threading.Lock()
AUTO_BACKUP_TASK=None

def backup_root():
    return Path.home()/"Desktop"/BACKUP_FOLDER_NAME

def _parse_backup_date(name):
    for fmt in ("%Y年%m月%d日","%Y-%m-%d"):
        try: return datetime.strptime(name,fmt).date()
        except ValueError: pass
    return None

def _parse_backup_time(name):
    base=name.split("（",1)[0].split("(",1)[0]
    try: return datetime.strptime(base,"%H点%M分%S秒").time()
    except ValueError: pass
    parts=base.split("-")
    if len(parts)>=3:
        try: return datetime.strptime("-".join(parts[:3]),"%H-%M-%S").time()
        except ValueError: pass
    return None

def _backup_date_name(value):
    return f"{value.year:04d}年{value.month:02d}月{value.day:02d}日"

def _backup_time_name(value):
    return f"{value.hour:02d}点{value.minute:02d}分{value.second:02d}秒"

def _backup_dir_is_empty(path):
    if not path.is_dir(): return False
    for item in path.iterdir():
        if item.name!=".DS_Store": return False
        item.unlink(missing_ok=True)
    return True

def _unique_backup_time_dir(date_dir,stamp):
    base=_backup_time_name(stamp); candidate=date_dir/base; suffix=2
    if _backup_dir_is_empty(candidate): return candidate
    while candidate.exists():
        candidate=date_dir/f"{base}（{suffix}）"
        if _backup_dir_is_empty(candidate): return candidate
        suffix+=1
    return candidate

def _cleanup_old_backups_unlocked(root,now):
    root.mkdir(parents=True,exist_ok=True,mode=0o700)
    cutoff=(now-timedelta(days=BACKUP_RETENTION_DAYS)).replace(tzinfo=None)
    legacy_groups={}
    for item in root.iterdir():
        if item.is_symlink() or not item.is_file() or not item.name.startswith("ChinaAutoExportCRM_") or item.suffix.lower() not in {".db",".xlsx"}:
            continue
        try: stamp=datetime.strptime(item.stem.removeprefix("ChinaAutoExportCRM_"),"%Y%m%d_%H%M%S_%f")
        except ValueError: continue
        legacy_groups.setdefault(stamp,[]).append(item)
    for stamp,files in sorted(legacy_groups.items()):
        date_dir=root/_backup_date_name(stamp); date_dir.mkdir(mode=0o700,exist_ok=True)
        session_dir=_unique_backup_time_dir(date_dir,stamp)
        session_dir.mkdir(mode=0o700,exist_ok=True)
        for item in files: os.replace(item,session_dir/item.name)
    for source_date_dir in list(root.iterdir()):
        if source_date_dir.is_symlink() or not source_date_dir.is_dir(): continue
        backup_date=_parse_backup_date(source_date_dir.name)
        if not backup_date: continue
        date_dir=root/_backup_date_name(backup_date)
        date_dir.mkdir(mode=0o700,exist_ok=True)
        for source_time_dir in list(source_date_dir.iterdir()):
            if source_time_dir.is_symlink() or not source_time_dir.is_dir(): continue
            backup_time=_parse_backup_time(source_time_dir.name)
            if not backup_time: continue
            stamp=datetime.combine(backup_date,backup_time)
            expected_time_dir=date_dir/_backup_time_name(stamp)
            if source_time_dir!=expected_time_dir or source_date_dir!=date_dir:
                target_dir=_unique_backup_time_dir(date_dir,stamp)
                target_dir.mkdir(mode=0o700,exist_ok=True)
                for item in source_time_dir.iterdir():
                    if item.name==".DS_Store":
                        item.unlink(missing_ok=True); continue
                    target=target_dir/item.name; suffix=2
                    while target.exists():
                        target=target_dir/f"{item.stem}（{suffix}）{item.suffix}"; suffix+=1
                    shutil.move(str(item),str(target))
                try: source_time_dir.rmdir()
                except OSError: pass
            else:
                target_dir=source_time_dir
            target_time=_parse_backup_time(target_dir.name)
            target_stamp=datetime.combine(backup_date,target_time) if target_time else stamp
            if target_stamp<cutoff: shutil.rmtree(target_dir,ignore_errors=True)
        if source_date_dir!=date_dir:
            (source_date_dir/".DS_Store").unlink(missing_ok=True)
            try: source_date_dir.rmdir()
            except OSError: pass
    for date_dir in root.iterdir():
        if date_dir.is_symlink() or not date_dir.is_dir(): continue
        backup_date=_parse_backup_date(date_dir.name)
        if not backup_date: continue
        for session_dir in list(date_dir.iterdir()):
            if session_dir.is_symlink() or not session_dir.is_dir(): continue
            backup_time=_parse_backup_time(session_dir.name)
            if backup_time and datetime.combine(backup_date,backup_time)<cutoff:
                shutil.rmtree(session_dir,ignore_errors=True)
        try: date_dir.rmdir()
        except OSError: pass

def cleanup_old_backups():
    with BACKUP_LOCK:
        _cleanup_old_backups_unlocked(backup_root(),datetime.now(ZoneInfo("Asia/Shanghai")))

def create_backup_bundle():
    if engine.url.get_backend_name()!="sqlite" or not engine.url.database or engine.url.database==":memory:":
        raise ValueError("当前完整备份功能仅支持本地 SQLite 数据库")
    source_path=Path(engine.url.database).expanduser().resolve()
    if not source_path.is_file(): raise ValueError("找不到 CRM 数据库文件")
    with BACKUP_LOCK:
        backup_dir=backup_root()
        backup_dir.mkdir(parents=True,exist_ok=True,mode=0o700)
        try: os.chmod(backup_dir,0o700)
        except OSError: pass
        now=datetime.now(ZoneInfo("Asia/Shanghai")); marker_path=backup_dir/".last_successful_backup"
        manifest_path=backup_dir/".last_backup_manifest.json"
        snapshot_fd,snapshot_name=tempfile.mkstemp(prefix=".crm-snapshot-",suffix=".db",dir=str(backup_dir))
        os.close(snapshot_fd); snapshot_path=Path(snapshot_name); os.chmod(snapshot_path,0o600)
        db=SessionLocal()
        try:
            with closing(sqlite3.connect(str(source_path),timeout=30)) as source, closing(sqlite3.connect(str(snapshot_path),timeout=30)) as target:
                source.backup(target)
                fingerprint=hashlib.sha256("\n".join(target.iterdump()).encode("utf-8")).hexdigest()
            previous={}
            try: previous=json.loads(manifest_path.read_text(encoding="utf-8"))
            except (OSError,ValueError): pass
            if previous.get("content_hash")==fingerprint:
                old_db=backup_dir/str(previous.get("database_relative_path") or "")
                old_xlsx=backup_dir/str(previous.get("excel_relative_path") or "")
                try: prior_saved_at=datetime.fromisoformat(str(previous.get("saved_at") or ""))
                except ValueError: prior_saved_at=datetime.min.replace(tzinfo=now.tzinfo)
                if old_db.is_file() and old_xlsx.is_file() and now-prior_saved_at<=timedelta(days=BACKUP_RETENTION_DAYS):
                    snapshot_path.unlink(missing_ok=True)
                    marker_tmp=backup_dir/".last_successful_backup.tmp"
                    marker_tmp.write_text(str(time.time()),encoding="utf-8"); os.chmod(marker_tmp,0o600); os.replace(marker_tmp,marker_path)
                    relative_folder=str(Path(previous["database_relative_path"]).parent)
                    return {"database_filename":old_db.name,"excel_filename":old_xlsx.name,
                      "database_relative_path":previous["database_relative_path"],"folder":f"桌面/{BACKUP_FOLDER_NAME}/{relative_folder}",
                      "database_size_bytes":old_db.stat().st_size,"excel_size_bytes":old_xlsx.stat().st_size,"reused":True}
            date_dir=backup_dir/_backup_date_name(now)
            date_dir.mkdir(mode=0o700,exist_ok=True); session_dir=_unique_backup_time_dir(date_dir,now)
            session_dir.mkdir(mode=0o700,exist_ok=True)
            db_path=session_dir/"ChinaAutoExportCRM.db"; xlsx_path=session_dir/"ChinaAutoExportCRM.xlsx"
            os.replace(snapshot_path,db_path)
            with xlsx_path.open("wb") as file: file.write(build_customer_backup(db).getvalue())
            os.chmod(db_path,0o600); os.chmod(xlsx_path,0o600)
            marker_tmp=backup_dir/".last_successful_backup.tmp"
            marker_tmp.write_text(str(time.time()),encoding="utf-8")
            os.chmod(marker_tmp,0o600); os.replace(marker_tmp,marker_path)
            relative_folder=f"{date_dir.name}/{session_dir.name}"
            manifest_tmp=backup_dir/".last_backup_manifest.tmp"
            manifest_tmp.write_text(json.dumps({"content_hash":fingerprint,"database_relative_path":f"{relative_folder}/{db_path.name}",
              "excel_relative_path":f"{relative_folder}/{xlsx_path.name}","saved_at":now.isoformat()},ensure_ascii=False),encoding="utf-8")
            os.chmod(manifest_tmp,0o600); os.replace(manifest_tmp,manifest_path)
            _cleanup_old_backups_unlocked(backup_dir,now)
            return {"database_filename":db_path.name,"excel_filename":xlsx_path.name,
              "database_relative_path":f"{relative_folder}/{db_path.name}","folder":f"桌面/{BACKUP_FOLDER_NAME}/{relative_folder}",
              "database_size_bytes":db_path.stat().st_size,
              "excel_size_bytes":xlsx_path.stat().st_size}
        except Exception:
            snapshot_path.unlink(missing_ok=True)
            if "session_dir" in locals(): shutil.rmtree(session_dir,ignore_errors=True)
            raise
        finally: db.close()

def automatic_backup_due():
    marker=Path.home()/"Desktop"/BACKUP_FOLDER_NAME/".last_successful_backup"
    try: return time.time()-float(marker.read_text(encoding="utf-8"))>=BACKUP_INTERVAL_SECONDS
    except (OSError,ValueError): return True

async def automatic_backup_worker():
    while True:
        try:
            await asyncio.to_thread(cleanup_old_backups)
            if automatic_backup_due():
                result=await asyncio.to_thread(create_backup_bundle)
                logging.info("Automatic CRM backup saved in %s",result["folder"])
        except Exception:
            logging.exception("Automatic CRM backup failed")
        await asyncio.sleep(BACKUP_CHECK_SECONDS)

@app.on_event("startup")
async def start_automatic_backup_worker():
    global AUTO_BACKUP_TASK
    AUTO_BACKUP_TASK=asyncio.create_task(automatic_backup_worker())

@app.on_event("shutdown")
async def stop_automatic_backup_worker():
    if AUTO_BACKUP_TASK:
        AUTO_BACKUP_TASK.cancel()

@app.get("/api/export/customers.xlsx")
def export_customer_backup(db:Session=Depends(get_db),user=Depends(current_user)):
    now=datetime.now(ZoneInfo("Asia/Shanghai"))
    filename=f"china-auto-crm-backup-{now:%Y-%m-%d-%H%M}.xlsx"
    return StreamingResponse(build_customer_backup(db),media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      headers={"Content-Disposition":f'attachment; filename="{filename}"',"Cache-Control":"no-store"})

@app.get("/api/export/quotes.xlsx")
def export_quote_backup(quote_date:date|None=None,db:Session=Depends(get_db),user=Depends(current_user)):
    rows=db.query(Quote).order_by(Quote.created_at.desc()).all()
    if quote_date: rows=[q for q in rows if _beijing_datetime(q.created_at).date()==quote_date]
    wb=Workbook(); wb.remove(wb.active)
    headers=["序号","报价编号","报价时间","客户编号","客户姓名","客户电话","车型","颜色","配置","数量","单价USD","总价USD","贸易条款","状态","备注"]
    data=[[i,q.quote_no,_beijing_datetime(q.created_at),q.customer.customer_code,q.customer.name,"虚拟号码" if q.customer.phone_e164.startswith("VIRTUAL-") else q.customer.phone_e164,q.vehicle,q.color,q.configuration,q.quantity,q.unit_price_usd,q.quantity*q.unit_price_usd,q.trade_term,q.status,q.notes] for i,q in enumerate(rows,1)]
    _backup_sheet(wb,"报价记录",headers,data,[8,18,20,15,20,18,20,12,20,9,14,15,12,12,30])
    output=BytesIO(); wb.save(output); output.seek(0)
    now=datetime.now(ZoneInfo("Asia/Shanghai")); scope=f"-{quote_date}" if quote_date else "-all"
    filename=f"china-auto-quotes{scope}-{now:%Y%m%d-%H%M}.xlsx"
    return StreamingResponse(output,media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      headers={"Content-Disposition":f'attachment; filename="{filename}"',"Cache-Control":"no-store"})

@app.post("/api/import/excel")
async def import_excel(file:UploadFile=File(...),db:Session=Depends(get_db),user=Depends(current_user)):
    if not file.filename.lower().endswith((".xlsx",".xlsm")): raise HTTPException(400,"请上传 .xlsx 文件")
    content=await file.read()
    try: wb=load_workbook(BytesIO(content),data_only=True); ws=wb.active
    except Exception: raise HTTPException(400,"Excel 文件无法读取")
    headers=[str(c.value or "").strip().lower() for c in ws[1]]
    aliases={"name":["姓名","客户姓名","name"],"social_followers":["社媒粉丝数量","粉丝数量","social_followers","followers"],"phone":["电话","手机号","原始电话","phone","号码"],"additional_phones":["其他电话号码","附加电话号码","additional_phones"],"removed_phones":["回收站电话号码（系统数据）","回收站电话号码","removed_phones"],"system_phone_id":["系统电话标识（导入用）"],
      "country":["国家","country"],"city":["城市","city"],"source":["来源","source"],"language":["语言","language"],"notes":["备注","notes"]}
    aliases["source_2"]=["第二社媒平台","source_2"]
    aliases["source_id_2"]=["第二社媒账号id/链接","第二社媒账号链接","source_id_2"]
    aliases["source_3"]=["第三社媒平台","source_3"]
    aliases["source_id_3"]=["第三社媒账号id/链接","第三社媒账号链接","source_id_3"]
    idx={}
    for key,names in aliases.items():
        for i,h in enumerate(headers):
            if h in [x.lower() for x in names]: idx[key]=i; break
    if "phone" not in idx: raise HTTPException(400,"Excel 第一行必须包含电话/手机号/phone 列")
    created=duplicates=invalid=0
    for row in ws.iter_rows(min_row=2,values_only=True):
        raw=str(row[idx["phone"]] or "").strip()
        if not raw: continue
        def val(k,default=""):
            return str(row[idx[k]] or default).strip() if k in idx and idx[k]<len(row) else default
        virtual=raw=="虚拟号码"
        p={"phone_e164":"","country":"","country_code":""} if virtual else normalize_phone(raw)
        if not virtual and not p["phone_e164"]: invalid+=1; continue
        imported_system_phone=val("system_phone_id")
        primary_phone=(imported_system_phone if virtual and imported_system_phone.startswith("VIRTUAL-") else f"VIRTUAL-EXCEL-{secrets.token_hex(12).upper()}") if virtual else p["phone_e164"]
        if find_phone_owner(db,primary_phone): duplicates+=1; continue
        extra_values=[]; removed_values=[]; extra_e164s={primary_phone}; invalid_extra=False; duplicate_extra=False
        for raw_extra in re.split(r"[\n,，;；]+",val("additional_phones")):
            raw_extra=raw_extra.strip()
            if not raw_extra: continue
            normalized_extra=normalize_phone(raw_extra); extra_e164=normalized_extra["phone_e164"]
            if not extra_e164: invalid_extra=True; break
            if extra_e164==primary_phone or extra_e164 in extra_e164s or find_phone_owner(db,extra_e164): duplicate_extra=True; break
            extra_e164s.add(extra_e164); extra_values.append({"original_phone":raw_extra,"phone_e164":extra_e164})
        raw_removed=val("removed_phones")
        if raw_removed and not duplicate_extra:
            try:
                removed_source=json.loads(raw_removed)
                if not isinstance(removed_source,list): raise ValueError("电话号码回收站数据格式错误")
                for item in removed_source:
                    raw_removed_phone=str((item or {}).get("original_phone") or (item or {}).get("phone_e164") or "").strip() if isinstance(item,dict) else str(item or "").strip()
                    if not raw_removed_phone: continue
                    normalized_removed=normalize_phone(raw_removed_phone); removed_e164=normalized_removed["phone_e164"]
                    if not removed_e164: invalid_extra=True; break
                    if removed_e164 in extra_e164s or find_phone_owner(db,removed_e164): duplicate_extra=True; break
                    extra_e164s.add(removed_e164)
                    removed_values.append({"id":str(item.get("id") or secrets.token_hex(8)),"original_phone":raw_removed_phone,
                      "phone_e164":removed_e164,"deleted_at":str(item.get("deleted_at") or datetime.utcnow().isoformat()+"Z")})
            except (TypeError,ValueError,json.JSONDecodeError): invalid_extra=True
        if invalid_extra: invalid+=1; continue
        if duplicate_extra: duplicates+=1; continue
        c=Customer(customer_code=f"TMP{secrets.token_hex(8)}",name=val("name"),social_followers=val("social_followers"),original_phone="虚拟号码" if virtual else raw,
          phone_e164=primary_phone,additional_phones=extra_values,removed_phones=removed_values,country=val("country",p["country"]) or p["country"],country_code=p["country_code"],
          city=val("city"),source=val("source","Excel导入"),source_2=val("source_2"),source_id_2=val("source_id_2"),source_3=val("source_3"),source_id_3=val("source_id_3"),language=val("language"),notes=val("notes"),owner_id=user.id)
        db.add(c); db.flush(); c.customer_code=f"CA{c.id:05d}"; created+=1
    db.commit()
    return {"created":created,"duplicates":duplicates,"invalid":invalid,"message":"导入完成；无国家代码的本地号码不会擅自猜测国家"}

app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
