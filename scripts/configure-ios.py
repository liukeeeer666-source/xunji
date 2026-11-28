#!/usr/bin/env python3
"""
配置寻迹 iOS 原生工程（Info.plist 权限、中文显示名、高德/百度跳转白名单与 AppIcon）
在 GitHub Actions 执行 npx cap sync ios 之后自动调用
"""
import json
import plistlib
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INFO_PLIST = ROOT / "ios" / "App" / "App" / "Info.plist"
APPICON_DIR = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "AppIcon.appiconset"
ICON_SRC = ROOT / "resources" / "AppIcon-1024.png"


def patch_info_plist() -> None:
    if not INFO_PLIST.exists():
        raise FileNotFoundError(f"未找到 Info.plist: {INFO_PLIST}")

    with INFO_PLIST.open("rb") as f:
        data = plistlib.load(f)

    # 应用中文显示名与简体中文系统弹窗语言
    data["CFBundleDisplayName"] = "寻迹"
    data["CFBundleDevelopmentRegion"] = "zh_CN"
    data["CFBundleLocalizations"] = ["zh_CN"]

    # 相机、相册、定位隐私权限说明文案
    data["NSCameraUsageDescription"] = "寻迹需要使用相机拍摄地点照片"
    data["NSPhotoLibraryUsageDescription"] = "寻迹需要访问相册以导入照片并读取照片自带的拍摄位置"
    data["NSPhotoLibraryAddUsageDescription"] = "寻迹需要权限以保存照片到您的系统相册"
    data["NSLocationWhenInUseUsageDescription"] = "寻迹需要获取您的当前位置，用于在拍照时自动记录精确的地点坐标"

    # 允许检测并唤起高德地图、百度地图、腾讯地图客户端
    schemes = set(data.get("LSApplicationQueriesSchemes", []))
    schemes.update(["iosamap", "baidumap", "qqmap"])
    data["LSApplicationQueriesSchemes"] = sorted(schemes)

    with INFO_PLIST.open("wb") as f:
        plistlib.dump(data, f, fmt=plistlib.FMT_XML, sort_keys=False)

    print("[configure-ios] Info.plist 权限与白名单配置完成")


def patch_app_icon() -> None:
    if not ICON_SRC.exists():
        print(f"[configure-ios] 未找到自定义图标 {ICON_SRC}，保留默认图标")
        return

    APPICON_DIR.mkdir(parents=True, exist_ok=True)
    # 清理旧图标文件并写入 iOS 单尺寸 1024x1024 现代 AppIcon 规范
    for item in APPICON_DIR.iterdir():
        if item.suffix.lower() == ".png":
            item.unlink()

    target_icon = APPICON_DIR / "AppIcon-1024.png"
    shutil.copy2(ICON_SRC, target_icon)

    contents = {
        "images": [
            {
                "filename": "AppIcon-1024.png",
                "idiom": "universal",
                "platform": "ios",
                "size": "1024x1024",
            }
        ],
        "info": {
            "author": "xcode",
            "version": 1,
        },
    }
    (APPICON_DIR / "Contents.json").write_text(
        json.dumps(contents, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print("[configure-ios] AppIcon-1024.png 桌面图标配置完成")


if __name__ == "__main__":
    patch_info_plist()
    patch_app_icon()
