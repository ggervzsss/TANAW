; The NSIS bootstrapper is shipped inside the complete offline SFX, together
; with its payload. Fail closed before the stock web target can download it.
!macro customInit
  !ifndef BUILD_UNINSTALLER
    ${IfNot} ${FileExists} "$EXEDIR\${APP_64_NAME}"
      MessageBox MB_OK|MB_ICONSTOP "The offline installation payload is missing. Please download and run the complete TANAW offline installer."
      Abort
    ${EndIf}
    ${StdUtils.HashFile} $R0 "SHA2-512" "$EXEDIR\${APP_64_NAME}"
    ${If} $R0 != "${APP_64_HASH}"
      MessageBox MB_OK|MB_ICONSTOP "The offline installation payload is damaged. Please download the complete TANAW offline installer again."
      Abort
    ${EndIf}
  !endif
!macroend

; TANAW look for the wizard: the app's pale green page colour and ink behind the header, welcome
; and finish pages. build/installerSidebar.bmp, uninstallerSidebar.bmp and installerHeader.bmp
; carry the emblem and are picked up by Electron Builder by name.
!define MUI_BGCOLOR "F4F8F5"
!define MUI_TEXTCOLOR "10241B"
!define MUI_ABORTWARNING
!define MUI_ABORTWARNING_TEXT "Stop installing TANAW Enterprise Desktop? You can run this installer again at any time."

!ifndef BUILD_UNINSTALLER
  !define MUI_FINISHPAGE_TITLE "TANAW Enterprise Desktop is ready"
  !define MUI_FINISHPAGE_TEXT "TANAW Enterprise Desktop is installed on this computer.$\r$\n$\r$\nOpen it and sign in with your establishment's TANAW account to set up your cameras and daily reports."
  !define MUI_FINISHPAGE_RUN_TEXT "Open TANAW Enterprise Desktop now"
!else
  !define MUI_FINISHPAGE_TITLE "TANAW has been removed"
  !define MUI_FINISHPAGE_TEXT "TANAW Enterprise Desktop and its local data for this Windows account have been removed from this computer."
!endif

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to TANAW Enterprise Desktop"
  !define MUI_WELCOMEPAGE_TEXT "This installer sets up TANAW Enterprise Desktop for camera monitoring and daily visitor reports.$\r$\n$\r$\nEverything it needs is included, so no internet connection is required to install. It uses about 5 GB of disk space and can take a few minutes.$\r$\n$\r$\nClose TANAW if it is open, then click Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Remove TANAW Enterprise Desktop"
  !define MUI_WELCOMEPAGE_TEXT "Uninstalling TANAW removes its local camera settings, saved sign-in, reports, and logs for this Windows account. Any reports that have not synced will be lost.$\r$\n$\r$\nClick Next to continue."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

!macro removeTanawLocalDirectory DIRECTORY
  ${If} ${FileExists} "${DIRECTORY}\."
    ClearErrors
    RMDir /r "${DIRECTORY}"
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONSTOP "TANAW could not clear its local files in ${DIRECTORY}. Close TANAW and retry the uninstall." /SD IDOK
      SetErrorLevel 1
      Abort
    ${EndIf}
  ${EndIf}
!macroend

!macro customUnInstall
  ; Electron Builder invokes the previous uninstaller with --updated on upgrades.
  ${IfNot} ${isUpdated}
    SetShellVarContext current
    !insertmacro removeTanawLocalDirectory "$APPDATA\${PRODUCT_NAME}"
    !insertmacro removeTanawLocalDirectory "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
    ${If} $installMode == "all"
      SetShellVarContext all
    ${EndIf}
  ${EndIf}
!macroend
