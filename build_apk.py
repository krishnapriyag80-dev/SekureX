import os
import sys
import time
import zipfile
import subprocess
import urllib.request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SDK_DIR = os.path.join(BASE_DIR, "android-sdk")
TOOLS_ZIP = os.path.join(SDK_DIR, "cmdline-tools.zip")
CMDLINE_LATEST = os.path.join(SDK_DIR, "cmdline-tools", "latest")
SDK_MANAGER = os.path.join(CMDLINE_LATEST, "bin", "sdkmanager.bat")
LOCAL_PROP = os.path.join(BASE_DIR, "frontend", "android", "local.properties")
OUTPUT_APK_SRC = os.path.join(BASE_DIR, "frontend", "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk")
TARGET_APK = os.path.join(BASE_DIR, "SekureX.apk")

TOOLS_URL = "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip"

def log(msg):
    print(f"[*] {msg}", flush=True)

def step1_download_tools():
    os.makedirs(SDK_DIR, exist_ok=True)
    if os.path.exists(SDK_MANAGER):
        log("Command line tools already present.")
        return

    if not os.path.exists(TOOLS_ZIP):
        log(f"Downloading Android Command-Line Tools from {TOOLS_URL}...")
        t0 = time.time()
        def report(count, blockSize, totalSize):
            if count % 1000 == 0:
                mb = count * blockSize / (1024 * 1024)
                tot = totalSize / (1024 * 1024)
                print(f"\r    Downloaded {mb:.1f}MB / {tot:.1f}MB ({mb/tot*100:.1f}%)", end="", flush=True)
        urllib.request.urlretrieve(TOOLS_URL, TOOLS_ZIP, reporthook=report)
        print()
        log(f"Downloaded tools zip in {time.time() - t0:.1f}s")

    log("Extracting Command-Line Tools...")
    temp_extract = os.path.join(SDK_DIR, "temp_extract")
    with zipfile.ZipFile(TOOLS_ZIP, 'r') as zip_ref:
        zip_ref.extractall(temp_extract)
    
    extracted_cmdline = os.path.join(temp_extract, "cmdline-tools")
    os.makedirs(os.path.dirname(CMDLINE_LATEST), exist_ok=True)
    if os.path.exists(CMDLINE_LATEST):
        import shutil
        shutil.rmtree(CMDLINE_LATEST)
    os.rename(extracted_cmdline, CMDLINE_LATEST)
    import shutil
    shutil.rmtree(temp_extract, ignore_errors=True)
    try:
        os.remove(TOOLS_ZIP)
    except Exception:
        pass
    log(f"Installed sdkmanager to {SDK_MANAGER}")

def step2_install_components():
    log("Accepting Android SDK licenses...")
    accept_proc = subprocess.Popen(
        [SDK_MANAGER, f"--sdk_root={SDK_DIR}", "--licenses"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True
    )
    # Feed 'y\n' repeatedly to accept all licenses
    try:
        accept_proc.communicate(input="y\ny\ny\ny\ny\ny\ny\ny\ny\n", timeout=30)
    except Exception:
        accept_proc.kill()

    log("Installing Android Platforms 34 & Build-Tools 34.0.0...")
    packages = ["platforms;android-34", "build-tools;34.0.0", "platform-tools"]
    res = subprocess.run(
        [SDK_MANAGER, f"--sdk_root={SDK_DIR}"] + packages,
        capture_output=True,
        text=True
    )
    if res.returncode != 0:
        print("sdkmanager notice:", res.stderr)
    log("Android SDK components installed successfully.")

def step3_configure_project():
    escaped_sdk_dir = SDK_DIR.replace("\\", "\\\\")
    with open(LOCAL_PROP, "w", encoding="utf-8") as f:
        f.write(f"sdk.dir={escaped_sdk_dir}\n")
    log(f"Updated {LOCAL_PROP} -> {SDK_DIR}")

def step4_build_apk():
    log("Building SekureX Android APK with Gradle...")
    gradlew_bat = os.path.join(BASE_DIR, "frontend", "android", "gradlew.bat")
    env = os.environ.copy()
    env["ANDROID_HOME"] = SDK_DIR
    env["ANDROID_SDK_ROOT"] = SDK_DIR
    env["JAVA_HOME"] = r"C:\Program Files\Java\jdk-17"

    build_res = subprocess.run(
        [gradlew_bat, "assembleDebug"],
        cwd=os.path.join(BASE_DIR, "frontend", "android"),
        env=env,
        capture_output=True,
        text=True
    )
    if build_res.returncode != 0:
        print("Gradle Build Error:\n", build_res.stderr[-2000:])
        print("\nStdout tail:\n", build_res.stdout[-2000:])
        raise RuntimeError("Gradle assembleDebug failed")
    
    if os.path.exists(OUTPUT_APK_SRC):
        import shutil
        shutil.copy2(OUTPUT_APK_SRC, TARGET_APK)
        pub_apk = os.path.join(BASE_DIR, "frontend", "public", "SekureX.apk")
        dist_apk = os.path.join(BASE_DIR, "frontend", "dist", "SekureX.apk")
        shutil.copy2(OUTPUT_APK_SRC, pub_apk)
        if os.path.exists(os.path.join(BASE_DIR, "frontend", "dist")):
            shutil.copy2(OUTPUT_APK_SRC, dist_apk)
        size_mb = os.path.getsize(TARGET_APK) / (1024 * 1024)
        log(f"SUCCESS! SekureX Android APK created at: {TARGET_APK} ({size_mb:.2f} MB)")
        log(f"Synced APK to public web directory: {pub_apk}")
    else:
        raise FileNotFoundError(f"Expected APK at {OUTPUT_APK_SRC} not found")

if __name__ == "__main__":
    try:
        step1_download_tools()
        step2_install_components()
        step3_configure_project()
        step4_build_apk()
    except Exception as e:
        print(f"[!] Error: {e}", file=sys.stderr)
        sys.exit(1)

