; iprint: the optional full video editor (docs/screenpresso-parity.md, section 3.1).
;
; The installer always carries resources\full (compositor, transcription, webcam segmentation).
; This adds one page with a "Full video editor" checkbox, unchecked on a first install; when it
; is unchecked, resources\full is deleted right after the files are laid down, and the app runs
; the simple editor (electron/edition.ts looks for resources\full\manifest.json). Running the
; installer again shows the page with the current choice and changes it.
;
; Included by electron-builder (nsis.include) at the top of its script, before MUI2 and the
; languages are loaded: hence numeric LCIDs in LangString (en_US 1033, pt_BR 1046, es_ES 3082,
; the nsis.installerLanguages in electron-builder.json5), and the page functions living inside
; the customPageAfterChangeDir macro, which electron-builder inserts once MUI2 is available.
; Everything is skipped for the uninstaller build, where an unused Var or Function would be a
; warning, and electron-builder runs makensis with warnings as errors.

!ifndef BUILD_UNINSTALLER
  !include nsDialogs.nsh
  !include LogicLib.nsh

  LangString iprintFullTitle 1033 "Video editor"
  LangString iprintFullTitle 1046 "Editor de vídeo"
  LangString iprintFullTitle 3082 "Editor de video"

  LangString iprintFullSubtitle 1033 "Choose which video editor to install."
  LangString iprintFullSubtitle 1046 "Escolha qual editor de vídeo instalar."
  LangString iprintFullSubtitle 3082 "Elija qué editor de video instalar."

  LangString iprintFullCheckbox 1033 "Full video editor"
  LangString iprintFullCheckbox 1046 "Editor de vídeo completo"
  LangString iprintFullCheckbox 3082 "Editor de video completo"

  LangString iprintFullHelp 1033 "Adds effects, layouts, captions, transcription and AI editing, and takes more disk space.$\r$\n$\r$\nWithout it, iprint uses the simple editor: trim, cut and save as MP4 or GIF. Screen recording and screenshots are the same in both.$\r$\n$\r$\nRun this installer again to change your choice."
  LangString iprintFullHelp 1046 "Acrescenta efeitos, layouts, legendas, transcrição e edição com IA, e ocupa mais espaço em disco.$\r$\n$\r$\nSem ele, o iprint usa o editor simples: cortar e salvar em MP4 ou GIF. A gravação de tela e os prints são iguais nos dois.$\r$\n$\r$\nPara mudar depois, rode este instalador de novo."
  LangString iprintFullHelp 3082 "Añade efectos, diseños, subtítulos, transcripción y edición con IA, y ocupa más espacio en disco.$\r$\n$\r$\nSin él, iprint usa el editor simple: recortar y guardar en MP4 o GIF. La grabación de pantalla y las capturas son iguales en ambos.$\r$\n$\r$\nPara cambiarlo después, vuelva a ejecutar este instalador."

  ; "1" keeps resources\full. Set from the existing installation in customInit, so a silent
  ; install or an auto-update (which skip the page) keeps whatever the user chose before.
  Var iprintFullEditor
  Var iprintFullCheckboxHandle

  !macro customInit
    ${If} ${FileExists} "$INSTDIR\resources\full\manifest.json"
      StrCpy $iprintFullEditor "1"
    ${Else}
      StrCpy $iprintFullEditor "0"
    ${EndIf}
  !macroend

  !macro customPageAfterChangeDir
    Page custom iprintFullEditorPageShow iprintFullEditorPageLeave

    Function iprintFullEditorPageShow
      ${If} ${isUpdated}
        Abort
      ${EndIf}
      !insertmacro MUI_HEADER_TEXT "$(iprintFullTitle)" "$(iprintFullSubtitle)"
      nsDialogs::Create 1018
      Pop $0
      ${If} $0 == error
        Abort
      ${EndIf}
      ${NSD_CreateCheckbox} 0 0 100% 12u "$(iprintFullCheckbox)"
      Pop $iprintFullCheckboxHandle
      ${If} $iprintFullEditor == "1"
        ${NSD_Check} $iprintFullCheckboxHandle
      ${EndIf}
      ${NSD_CreateLabel} 0 20u 100% 100u "$(iprintFullHelp)"
      Pop $0
      nsDialogs::Show
    FunctionEnd

    Function iprintFullEditorPageLeave
      ${NSD_GetState} $iprintFullCheckboxHandle $0
      ${If} $0 == ${BST_CHECKED}
        StrCpy $iprintFullEditor "1"
      ${Else}
        StrCpy $iprintFullEditor "0"
      ${EndIf}
    FunctionEnd
  !macroend

  !macro customInstall
    ${If} $iprintFullEditor != "1"
      RMDir /r "$INSTDIR\resources\full"
    ${EndIf}
  !macroend
!endif
