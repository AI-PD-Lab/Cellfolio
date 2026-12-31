; Per-user installer. The project collection lives outside the application folder.
#ifndef ReleaseVersion
  #error A release version is required
#endif
#define Bin "..\release\Cellfolio-win32-x64"
[Setup]
AppId={{E6563A6B-6EC6-54F9-A5FC-57425345AB07}
AppName=Cellfolio
AppVersion={#ReleaseVersion}
VersionInfoVersion={#ReleaseVersion}.0
AppPublisher=Cellfolio Studio
AppPublisherURL=https://github.com/Jetzu/Cellfolio
AppSupportURL=https://github.com/Jetzu/Cellfolio/issues
AppUpdatesURL=https://github.com/Jetzu/Cellfolio/releases/latest
DefaultDirName={localappdata}\Programs\Cellfolio
DefaultGroupName=Cellfolio
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
ChangesAssociations=yes
DisableProgramGroupPage=yes
DisableDirPage=yes
WizardStyle=modern
MinVersion=10.0.19041
UninstallDisplayIcon={app}\Cellfolio.exe
SetupIconFile=app.ico
CloseApplications=yes
RestartApplications=no
OutputDir=..\release\downloads
OutputBaseFilename=Cellfolio-Windows-x64
Compression=lzma2/fast
SolidCompression=yes
SetupLogging=yes

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#Bin}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Cellfolio"; Filename: "{app}\Cellfolio.exe"; WorkingDir: "{app}"; AppUserModelID: "Studio.Cellfolio.Editor"
Name: "{autodesktop}\Cellfolio"; Filename: "{app}\Cellfolio.exe"; WorkingDir: "{app}"; AppUserModelID: "Studio.Cellfolio.Editor"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Classes\Cellfolio.Project"; ValueType: string; ValueData: "Cellfolio Project"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Cellfolio.Project\DefaultIcon"; ValueType: string; ValueData: """{app}\Cellfolio.exe"",0"
Root: HKCU; Subkey: "Software\Classes\Cellfolio.Project\shell\open\command"; ValueType: string; ValueData: """{app}\Cellfolio.exe"" -- ""%1"""
Root: HKCU; Subkey: "Software\Classes\.cellfolio"; ValueType: string; ValueData: "Cellfolio.Project"; Flags: createvalueifdoesntexist uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.cellfolio\OpenWithProgids"; ValueType: string; ValueName: "Cellfolio.Project"; ValueData: ""; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\Cellfolio.Package"; ValueType: string; ValueData: "Cellfolio Package"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Cellfolio.Package\DefaultIcon"; ValueType: string; ValueData: """{app}\Cellfolio.exe"",0"
Root: HKCU; Subkey: "Software\Classes\Cellfolio.Package\shell\open\command"; ValueType: string; ValueData: """{app}\Cellfolio.exe"" -- ""%1"""
Root: HKCU; Subkey: "Software\Classes\.cfpack"; ValueType: string; ValueData: "Cellfolio.Package"; Flags: createvalueifdoesntexist uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.cfpack\OpenWithProgids"; ValueType: string; ValueName: "Cellfolio.Package"; ValueData: ""; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\cellfolio"; ValueType: string; ValueData: "URL:Cellfolio"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\cellfolio"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\cellfolio\shell\open\command"; ValueType: string; ValueData: """{app}\Cellfolio.exe"" -- ""%1"""

[Run]
Filename: "{app}\Cellfolio.exe"; Description: "Open Cellfolio"; Flags: nowait postinstall skipifsilent

[Code]
procedure RemoveAssociation(Extension, Handler: String);
var
  Current, Key: String;
begin
  Key := 'Software\Classes\' + Extension;
  if RegQueryStringValue(HKCU, Key, '', Current) and (Current = Handler) then
    RegDeleteValue(HKCU, Key, '');
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usUninstall then begin
    RemoveAssociation('.cellfolio', 'Cellfolio.Project');
    RemoveAssociation('.cfpack', 'Cellfolio.Package');
  end;
end;
