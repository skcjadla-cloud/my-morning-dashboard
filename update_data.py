#!/usr/bin/env python3
"""아침 대시보드 데이터 암호화 스크립트.

평문 JSON(일정·뉴스 등)을 PBKDF2-SHA256 + AES-256-GCM 으로 암호화해
data.enc.json 만 저장소에 남긴다. PIN 은 코드에 저장하지 않는다.

사용 예
    DASHBOARD_PIN=**** python3 update_data.py data.json
    python3 update_data.py data.json --pin ****
    python3 update_data.py data.json --publish      # 커밋 + 푸시까지

PIN 을 인자로 주지 않으면 실행 중에 안전하게 입력받는다(getpass).
출력 형식: {"salt","iv","ciphertext","iterations"} (모두 base64, 이터레이션 제외)
"""
from __future__ import annotations

import argparse
import base64
import getpass
import json
import os
import subprocess
import sys
from pathlib import Path

DEFAULT_ITERATIONS = 200_000
MIN_ITERATIONS = 100_000
DEFAULT_OUT = Path(__file__).resolve().parent / "data.enc.json"


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def derive_key(pin: str, salt: bytes, iterations: int) -> bytes:
    import hashlib

    return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, iterations, dklen=32)


def aes_gcm_encrypt(key: bytes, nonce: bytes, plaintext: bytes) -> bytes:
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM

        return AESGCM(key).encrypt(nonce, plaintext, None)
    except ImportError:
        from Crypto.Cipher import AES  # pycryptodome fallback

        cipher = AES.new(key, AES.MODE_GCM, nonce=nonce, mac_len=16)
        ciphertext, tag = cipher.encrypt_and_digest(plaintext)
        return ciphertext + tag


def read_pin(cli_pin: str | None) -> str:
    pin = cli_pin or os.environ.get("DASHBOARD_PIN") or ""
    if not pin:
        if not sys.stdin.isatty():
            sys.exit("PIN 이 없습니다. DASHBOARD_PIN 환경변수나 --pin 인자로 넘겨 주세요.")
        pin = getpass.getpass("대시보드 PIN: ")
        confirm = getpass.getpass("대시보드 PIN 확인: ")
        if pin != confirm:
            sys.exit("PIN 이 일치하지 않습니다.")
    if not (4 <= len(pin) <= 12):
        sys.exit("PIN 은 4~12자리여야 합니다.")
    return pin


def main() -> int:
    parser = argparse.ArgumentParser(description="대시보드 JSON → data.enc.json")
    parser.add_argument("source", help="평문 JSON 파일 경로")
    parser.add_argument("--pin", help="대시보드 PIN (없으면 DASHBOARD_PIN 환경변수 또는 대화형 입력)")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="출력 파일 (기본: data.enc.json)")
    parser.add_argument("--iterations", type=int, default=DEFAULT_ITERATIONS, help="PBKDF2 반복 횟수")
    parser.add_argument("--publish", action="store_true", help="생성 후 git add/commit/push")
    args = parser.parse_args()

    if args.iterations < MIN_ITERATIONS:
        sys.exit(f"iterations 는 {MIN_ITERATIONS:,} 이상이어야 합니다.")

    src = Path(args.source)
    if not src.is_file():
        sys.exit(f"입력 파일을 찾을 수 없습니다: {src}")

    try:
        data = json.loads(src.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        sys.exit(f"JSON 파싱 실패: {exc}")

    if not isinstance(data, dict):
        sys.exit("최상위는 JSON 객체여야 합니다.")

    pin = read_pin(args.pin)
    plaintext = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    salt = os.urandom(16)
    nonce = os.urandom(12)
    key = derive_key(pin, salt, args.iterations)
    ciphertext = aes_gcm_encrypt(key, nonce, plaintext)

    payload = {
        "salt": b64(salt),
        "iv": b64(nonce),
        "ciphertext": b64(ciphertext),
        "iterations": args.iterations,
    }

    out = Path(args.out).resolve()
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"암호화 완료 → {out}  (평문 {len(plaintext):,}B → 암호문 {len(ciphertext):,}B, {args.iterations:,}회)")

    if args.publish:
        repo = out.parent
        try:
            subprocess.run(["git", "-C", str(repo), "add", out.name], check=True)
            subprocess.run(
                ["git", "-C", str(repo), "commit", "-m", "chore: 아침 대시보드 데이터 갱신"],
                check=True,
            )
            subprocess.run(["git", "-C", str(repo), "push", "origin", "HEAD"], check=True)
            print("GitHub 에 푸시했습니다. Pages 반영까지 보통 30~60초 걸립니다.")
        except subprocess.CalledProcessError as exc:
            print(f"푸시 실패: {exc}. data.enc.json 은 생성되어 있습니다.", file=sys.stderr)
            return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
