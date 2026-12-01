// Builds the debug APK: android/app/build/outputs/apk/debug/app-debug.apk
const { execSync } = require('child_process')
const path = require('path')

const androidDir = path.join(__dirname, '..', 'android')
const gradlew = path.join(androidDir, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')
execSync(`"${gradlew}" assembleDebug`, { cwd: androidDir, stdio: 'inherit' })
