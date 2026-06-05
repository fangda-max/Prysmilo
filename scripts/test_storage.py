#!/usr/bin/env python3
"""
存储后端测试脚本

用法：
  python scripts/test_storage.py
"""

import os
import sys
from pathlib import Path

# 添加项目根目录到 Python 路径
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

DATA_DIR = Path(__file__).resolve().parents[1] / "data"

from services.storage.factory import create_storage_backend


def test_storage():
    """测试当前配置的存储后端"""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    print("=" * 60)
    print("Prysmilo 存储后端测试")
    print("=" * 60)
    
    # 显示当前配置
    backend_type = os.getenv("STORAGE_BACKEND", "json")
    print(f"\n当前存储后端: {backend_type}")
    
    if backend_type in ("sqlite", "postgres", "postgresql", "mysql", "database"):
        database_url = os.getenv("DATABASE_URL", "")
        if database_url:
            # 隐藏密码
            if "://" in database_url and "@" in database_url:
                protocol, rest = database_url.split("://", 1)
                if "@" in rest:
                    credentials, host = rest.split("@", 1)
                    if ":" in credentials:
                        username, _ = credentials.split(":", 1)
                        database_url = f"{protocol}://{username}:****@{host}"
            print(f"数据库连接: {database_url}")
        else:
            print(f"数据库连接: 本地 SQLite (data/auth_keys.db)")
    
    elif backend_type == "git":
        repo_url = os.getenv("GIT_REPO_URL", "")
        branch = os.getenv("GIT_BRANCH", "main")
        file_path = os.getenv("GIT_AUTH_KEYS_FILE_PATH", "auth_keys.json")
        print(f"Git 仓库: {repo_url}")
        print(f"Git 分支: {branch}")
        print(f"文件路径: {file_path}")
    
    print("\n" + "=" * 60)
    
    try:
        # 创建存储后端
        print("\n[1/5] 创建存储后端...")
        storage = create_storage_backend(DATA_DIR)
        print("✅ 存储后端创建成功")
        
        # 获取后端信息
        print("\n[2/5] 获取后端信息...")
        info = storage.get_backend_info()
        print(f"✅ 后端类型: {info.get('type')}")
        print(f"   描述: {info.get('description')}")
        for key, value in info.items():
            if key not in ('type', 'description'):
                print(f"   {key}: {value}")
        
        # 健康检查
        print("\n[3/5] 执行健康检查...")
        health = storage.health_check()
        status = health.get("status")
        if status == "healthy":
            print(f"✅ 健康状态: {status}")
        else:
            print(f"❌ 健康状态: {status}")
            print(f"   错误: {health.get('error')}")
            return False
        
        # 读取数据
        print("\n[4/5] 读取鉴权密钥数据...")
        auth_keys = storage.load_auth_keys()
        print(f"✅ 成功读取 {len(auth_keys)} 条鉴权密钥")
        
        # 写入测试（可选）
        print("\n[5/5] 测试写入功能...")
        test_key = {
            "id": "test-key-" + str(os.getpid()),
            "name": "storage-test",
            "role": "user",
            "key_hash": "test-hash",
            "enabled": True,
        }

        test_auth_keys = auth_keys + [test_key]
        storage.save_auth_keys(test_auth_keys)
        print("✅ 写入测试密钥成功")
        
        # 验证写入
        reloaded = storage.load_auth_keys()
        if len(reloaded) == len(test_auth_keys):
            print("✅ 验证写入成功")
        else:
            print(f"❌ 验证失败: 期望 {len(test_auth_keys)} 条密钥，实际 {len(reloaded)} 条")
            return False

        # 恢复原始数据
        storage.save_auth_keys(auth_keys)
        print("✅ 恢复原始数据")
        
        print("\n" + "=" * 60)
        print("✅ 所有测试通过！")
        print("=" * 60)
        return True
        
    except Exception as e:
        print(f"\n❌ 测试失败: {e}")
        import traceback
        traceback.print_exc()
        return False


if __name__ == "__main__":
    success = test_storage()
    sys.exit(0 if success else 1)
