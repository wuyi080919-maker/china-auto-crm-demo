import os, secrets as random_secrets
from pathlib import Path
from datetime import datetime, timedelta
from jose import jwt, JWTError
from passlib.context import CryptContext
from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from .database import get_db
from .models import User

def load_secret_key():
    configured = os.getenv("SECRET_KEY", "").strip()
    if configured:
        return configured
    key_file = Path(__file__).resolve().parents[1] / ".secret_key"
    try:
        return key_file.read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        key = random_secrets.token_urlsafe(48)
        try:
            fd = os.open(key_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(key)
            return key
        except FileExistsError:
            return key_file.read_text(encoding="utf-8").strip()

SECRET_KEY = load_secret_key()
ALGORITHM = "HS256"
pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2 = OAuth2PasswordBearer(tokenUrl="/api/login")

def hash_password(password): return pwd.hash(password)
def verify_password(password, hashed): return pwd.verify(password, hashed)
def create_token(user):
    return jwt.encode({"sub": str(user.id), "ver": int(user.session_version or 0), "exp": datetime.utcnow()+timedelta(hours=12)}, SECRET_KEY, algorithm=ALGORITHM)

def current_user(token: str = Depends(oauth2), db: Session = Depends(get_db)):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        uid = payload.get("sub")
        token_version = int(payload.get("ver", 0))
        user = db.get(User, int(uid))
    except (JWTError, ValueError, TypeError):
        user = None
    if not user or not user.active or token_version != int(user.session_version or 0):
        raise HTTPException(401, "登录已过期，请重新登录")
    return user

def admin_user(user=Depends(current_user)):
    if user.role != "admin":
        raise HTTPException(403, "需要管理员权限")
    return user
