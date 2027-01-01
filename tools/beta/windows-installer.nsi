Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor zlib
SetDatablockOptimize on
Name "Wild Guardians Africa"
OutFile "${DEST}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Wild Guardians Africa"
VIAddVersionKey "CompanyName" "Wild Guardians Africa"
VIAddVersionKey "FileDescription" "Wild Guardians Africa Setup (Windows x64)"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Wild Guardians Africa"
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define EXE "wild-campaign-app.exe"
!ifdef QA_DIR
  !define APPDIR "${QA_DIR}\Game"
  !define UNKEY "Software\WGA-QA-${QA_ID}"
  !define STARTLINK "${QA_DIR}\StartMenu\Wild Guardians Africa.lnk"
  !define DESKLINK "${QA_DIR}\Desktop\Wild Guardians Africa.lnk"
!else
  !define APPDIR "$LOCALAPPDATA\Programs\Wild Guardians Africa"
  !define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\WildGuardiansAfrica"
  !define STARTLINK "$SMPROGRAMS\Wild Guardians Africa.lnk"
  !define DESKLINK "$DESKTOP\Wild Guardians Africa.lnk"
!endif
InstallDir "${APPDIR}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Spanish"

LangString GameComponent ${LANG_ENGLISH} "Game and Start menu shortcut"
LangString GameComponent ${LANG_SPANISH} "Juego y acceso directo en el menú Inicio"
LangString DeskComponent ${LANG_ENGLISH} "Desktop shortcut"
LangString DeskComponent ${LANG_SPANISH} "Acceso directo en el escritorio"
LangString GameHelp ${LANG_ENGLISH} "Install Wild Guardians Africa for your Windows account."
LangString GameHelp ${LANG_SPANISH} "Instala Wild Guardians Africa para tu cuenta de Windows."
LangString DeskHelp ${LANG_ENGLISH} "Launch the game from your desktop."
LangString DeskHelp ${LANG_SPANISH} "Abre el juego desde el escritorio."
LangString Collision ${LANG_ENGLISH} "An existing file or link prevents safe installation. Check $INSTDIR."
LangString Collision ${LANG_SPANISH} "Un archivo o enlace existente impide instalar el juego de forma segura. Revisa $INSTDIR."
LangString Invalid ${LANG_ENGLISH} "Unable to verify the game directory. No files were removed."
LangString Invalid ${LANG_SPANISH} "No se pudo verificar el directorio del juego. No se eliminó ningún archivo."
LangString Arch ${LANG_ENGLISH} "Wild Guardians Africa requires 64-bit Windows."
LangString Arch ${LANG_SPANISH} "Wild Guardians Africa requiere Windows de 64 bits."

Var Registered
!macro Refuse message
  MessageBox MB_OK|MB_ICONSTOP "$(${message})" /SD IDOK
  SetErrorLevel 1
  Abort
!macroend

!macro RejectLink item
  StrCpy $9 "${item}"
  System::Call 'kernel32::GetFileAttributesW(w r9)i.r8'
  ${If} $8 != -1
    IntOp $8 $8 & 0x400
    ${If} $8 != 0
      !insertmacro Refuse Invalid
    ${EndIf}
  ${EndIf}
!macroend
!include "${WORK}\inventory.nsh"

; A replaced shortcut belongs to the user. Compare with our original before removal.
!macro CheckShortcut name link stem
Function ${name}
  StrCpy $5 0
  IfFileExists "${link}" 0 done
  IfFileExists "$INSTDIR\${stem}.bin" 0 done
  ClearErrors
  FileOpen $0 "${link}" r
  IfErrors done
  FileOpen $1 "$INSTDIR\${stem}.bin" r
  IfErrors closeFirst
  compare:
    ClearErrors
    FileReadByte $0 $2
    IfErrors tail
    FileReadByte $1 $3
    IfErrors closeBoth
    StrCmp $2 $3 compare closeBoth
  tail:
    ClearErrors
    FileReadByte $1 $3
    IfErrors 0 closeBoth
    StrCpy $5 1
  closeBoth:
    FileClose $1
  closeFirst:
    FileClose $0
  done:
    ClearErrors
FunctionEnd
!macroend

!macro LinkFunctions prefix
  !insertmacro CheckShortcut "${prefix}Start" "${STARTLINK}" "Start"
  !insertmacro CheckShortcut "${prefix}Desk" "${DESKLINK}" "Desk"
!macroend
!insertmacro LinkFunctions ""
!insertmacro LinkFunctions "un."

!macro Shortcut name dest
  Call ${name}
  ${If} $5 == 1
    Delete "${dest}"
  ${EndIf}
  ${IfNot} ${FileExists} "${dest}"
    SetOutPath "$INSTDIR"
    CreateShortCut "${dest}" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0 SW_SHOWNORMAL "" "Wild Guardians Africa"
    CopyFiles /SILENT "${dest}" "$INSTDIR\${name}.bin"
  ${EndIf}
!macroend

Section "$(GameComponent)" Game
  SectionIn RO
  StrCpy $INSTDIR "${APPDIR}"
  !insertmacro RejectLink "$INSTDIR"
  !insertmacro CheckFolders
  !insertmacro RejectLink "$INSTDIR\Start.bin"
  !insertmacro RejectLink "$INSTDIR\Desk.bin"
  !insertmacro CheckFiles
  ${If} $Registered == 0
    IfFileExists "$INSTDIR\Start.bin" collision
    IfFileExists "$INSTDIR\Desk.bin" collision
  ${EndIf}
  Goto install
  collision:
    !insertmacro Refuse Collision
  install:
    !insertmacro InstallFiles
    SetOutPath "$INSTDIR"
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    WriteRegStr HKCU "${UNKEY}" "DisplayName" "Wild Guardians Africa"
    WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${UNKEY}" "Publisher" "Wild Guardians Africa"
    WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${UNKEY}" "DisplayIcon" '"$INSTDIR\${EXE}",0'
    WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
    WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" ${SIZE_KB}
    WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
    WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
    !insertmacro Shortcut Start "${STARTLINK}"
    ${IfNot} ${SectionIsSelected} 1
      Call Desk
      ${If} $5 == 1
        Delete "${DESKLINK}"
      ${EndIf}
      Delete "$INSTDIR\Desk.bin"
    ${EndIf}
SectionEnd

Section /o "$(DeskComponent)" Desk
  !insertmacro Shortcut Desk "${DESKLINK}"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${Game} "$(GameHelp)"
  !insertmacro MUI_DESCRIPTION_TEXT ${Desk} "$(DeskHelp)"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Function .onInit
  SetShellVarContext current
  SetRegView 64
  ${IfNot} ${RunningX64}
    !insertmacro Refuse Arch
  ${EndIf}
  StrCpy $INSTDIR "${APPDIR}"
  StrCpy $Registered 0
  ReadRegStr $0 HKCU "${UNKEY}" "InstallLocation"
  ${If} $0 == $INSTDIR
    StrCpy $Registered 1
    Call Desk
    ${If} $5 == 1
      !insertmacro SelectSection ${Desk}
    ${EndIf}
  ${ElseIf} $0 != ""
    !insertmacro Refuse Collision
  ${EndIf}
  !ifdef QA_DIR
    IfFileExists "${QA_DIR}\desktop.flag" 0 +2
    SectionSetFlags ${Desk} ${SF_SELECTED}
  !endif
FunctionEnd

Function un.onInit
  SetShellVarContext current
  SetRegView 64
  ReadRegStr $0 HKCU "${UNKEY}" "InstallLocation"
  ${If} $INSTDIR != "${APPDIR}"
  ${OrIf} $0 != $INSTDIR
    !insertmacro Refuse Invalid
  ${EndIf}
  !insertmacro RejectLink "$INSTDIR"
  !insertmacro CheckFolders
FunctionEnd

Section "Uninstall"
  Call un.Start
  ${If} $5 == 1
    Delete "${STARTLINK}"
  ${EndIf}
  Call un.Desk
  ${If} $5 == 1
    Delete "${DESKLINK}"
  ${EndIf}
  Delete "$INSTDIR\Start.bin"
  Delete "$INSTDIR\Desk.bin"
  !insertmacro RemoveFiles
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "${UNKEY}"
  RMDir "$INSTDIR"
SectionEnd
