using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Reflection;
class Program {
 const string Page="https://fiendfinder.invalid/";
 [STAThread] static void Main(string[] args){
  ApplicationConfiguration.Initialize();
  bool test=args.Contains("--self-test");
  using var form=new Form{Text="Fiend Finder Live  ·  TibiaTracker",Width=Math.Min(1320,Screen.PrimaryScreen!.WorkingArea.Width),Height=Math.Min(850,Screen.PrimaryScreen.WorkingArea.Height),MinimumSize=new Size(680,480),StartPosition=FormStartPosition.CenterScreen,BackColor=Color.FromArgb(12,18,25),ShowInTaskbar=!test,Opacity=test?0:1};
  if(test){form.StartPosition=FormStartPosition.Manual;form.Location=new Point(-30000,-30000);}
  var web=new WebView2{Dock=DockStyle.Fill,DefaultBackgroundColor=form.BackColor};
  form.Controls.Add(web);
  void Fail(string s){
   Environment.ExitCode=1;
   if(test)File.WriteAllText("check.txt",s);
   else MessageBox.Show(form,s,"Fiend Finder");
   form.Close();
  }
  form.Shown+=async (_,_)=>{
   try{
    var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),test?"FiendFinderLiveTest":"FiendFinderLive","WebView"));
    await web.EnsureCoreWebView2Async(env);
    var core=web.CoreWebView2;
    core.Settings.AreHostObjectsAllowed=false;
    core.Settings.IsWebMessageEnabled=true;
    bool obsAllowed=false;
    async Task CameraPermission(CoreWebView2PermissionState state){
     await core.Profile.SetPermissionStateAsync(CoreWebView2PermissionKind.Camera,Page,state);
     obsAllowed=state==CoreWebView2PermissionState.Allow;
    }
    try{await CameraPermission(CoreWebView2PermissionState.Default);}catch(NotImplementedException){}
    core.WebMessageReceived+=async (_,e)=>{
     if(e.Source!=Page)return;
     var message=e.TryGetWebMessageAsString();
     await Task.Yield();
     if(form.IsDisposed)return;
     try{
      if(message.StartsWith("book-read:")){
       try{
        if(message.Length>3000000)throw new InvalidDataException();
        var rows=await GridReader.Read(Convert.FromBase64String(message[10..]));
        core.PostWebMessageAsString("book-result:"+System.Text.Json.JsonSerializer.Serialize(rows));
       }catch{core.PostWebMessageAsString("book-error");}
      }else if(message=="obs-release"){
       await CameraPermission(CoreWebView2PermissionState.Default);
      }else if(message=="obs-request"||message=="book-request"){
       if(MessageBox.Show(form,"Allow camera access to find OBS Virtual Camera? Only the OBS video feed will be requested. No microphone.","Connect OBS",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes){
        core.PostWebMessageAsString(message=="book-request"?"book-denied":"obs-denied");return;
       }
       await CameraPermission(CoreWebView2PermissionState.Allow);
       core.PostWebMessageAsString(message=="book-request"?"book-ready":"obs-ready");
      }
     }catch{if(!form.IsDisposed)core.PostWebMessageAsString(message=="book-request"?"book-denied":"obs-denied");}
    };
    core.Settings.IsStatusBarEnabled=false;
    core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
    core.WebResourceRequested+=(_,e)=>{
     e.Response=e.Request.Uri==Page?env.CreateWebResourceResponse(Assembly.GetExecutingAssembly().GetManifestResourceStream("MapPage"),200,"OK","Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store"):env.CreateWebResourceResponse(null,403,"Offline","");
    };
    core.NavigationStarting+=(_,e)=>e.Cancel=e.Uri!=Page;
    core.NewWindowRequested+=(_,e)=>e.Handled=true;
    core.PermissionRequested+=(_,e)=>e.State=e.Uri==Page&&((e.IsUserInitiated&&e.PermissionKind==CoreWebView2PermissionKind.ClipboardRead)||(obsAllowed&&e.PermissionKind==CoreWebView2PermissionKind.Camera))?CoreWebView2PermissionState.Allow:CoreWebView2PermissionState.Deny;
    core.NavigationCompleted+=async (_,e)=>{
     if(!e.IsSuccess){if(e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)Fail(e.WebErrorStatus.ToString());return;}
     if(!test)return;
     try{
      await Task.Delay(700);
      string result=await core.ExecuteScriptAsync("(()=>{if(dashboard.hidden)return false;$('#openRoutes').click();if($('#routes').hidden)return false;$('#routeBack').click();$('#resume').click();if(nearestCity(32469,32241,100)!=='Thais'||nearestCity(32470,32241,100)!==''||nearestCity(31800,31000,100)!=='')return false;if(!img.naturalWidth||!$('#labels').checked||$('#points').checked||$('#guides').checked)return false;$('#town').click();$('.boat[aria-label^=Thais]').click();if(pin.x!==32310||pin.z!==7)return false;$('#message').value='The monster is very far to the north.';$('#add').click();if(!$('#history').textContent.includes('Thais'))return false;$('#clear').click();$('#town').click();$('.carpet[aria-label^=Edron]').click();if(pin.z!==7||pin.x!==33193||z!==7)return false;$('#town').click();$('.city[aria-label^=Edron]').click();if(pin.z!==7||pin.x!==33217)return false;setPin(32900,32100);$('#message').value='The monster is very far to the north.';$('#add').click();$('#home').click();if(dashboard.hidden)return false;$('#openImb').click();$('#emptyPlan').click();$('#preset').click();if($('#imb').hidden||$('#fees').textContent!=='750,000 gp'||$('#prices input')===null)return false;$('#emptyPlan').click();$('#imbBack').click();$('#resume').click();if(!dashboard.hidden||clues.length!==1||!matches.length||z!==7)return false;if(!suggestions.length||$('#nextCard').hidden)return false;$('#showNext').click();if(pin||clues.length!==1||cx!==suggestions[0].x)return false;$('#alternative').click();if(choice!==1)return false;if($('#list .mobIcon')===null||!$('#list .mobIcon').src.startsWith('data:image/png'))return false;const n=kills.length;$('#list button').click();if($('#kill').hidden||$('#hunt').hidden)return false;$('#hunt').click();if(!focus.hunt||$('#bearing').hidden||z!==clues[0].z||clues.length!==1)return false;for(let i=0;i<100&&focus.hunt;i++){const leg=currentLeg();if(z!==leg.p[2])return false;$('#nextLeg').click();if(leg.change&&(z!==leg.p[2]+leg.change||!currentLeg().landing))return false;}if(focus.hunt||cx!==focus.p[0]||cy!==focus.p[1])return false;$('#kill').click();$('#kill').click();if(kills.length!==n+1||!$('#kill').disabled)return false;$('#clear').click();if(suggestions.length||!$('#nextCard').hidden)return false;if(JSON.parse(localStorage.getItem(recordKey)).length!==n+1)return false;$('#records').click();if(!$('#entries .mobIcon'))return false;$('#entries button').click();return kills.length===n&&savedId===null})()");
      File.WriteAllText("check.txt",result);
      Environment.ExitCode=result=="true"?0:1;form.Close();
     }catch(Exception ex){Fail(ex.Message);}
    };
    core.Navigate(Page);
   }catch(Exception ex){Fail(ex.Message);}
  };
  Application.Run(form);
 }
}
