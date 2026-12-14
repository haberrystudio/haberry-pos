; Upgrading an existing shop must never cost them their data.
;
; The database, licence and backups live under %APPDATA%\Haberry POS, outside the
; install folder, so replacing the program leaves them untouched. electron-builder
; removes the previous version before laying down the new one; these hooks make
; sure nothing else gets swept up with it.

!macro customUnInstall
  ; Only the desktop shortcut. The shop's data is deliberately left in place —
  ; an uninstall during an upgrade would otherwise wipe the whole till history.
  Delete "$DESKTOP\${PRODUCT_FILENAME}.lnk"
!macroend

!macro customRemoveFiles
  ; Remove the program files only, never %APPDATA%.
  RMDir /r "$INSTDIR"
!macroend
