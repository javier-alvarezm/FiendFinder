using Windows.Media.Ocr;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;
internal static class GridReader {
 internal static async Task<string[]> Read(byte[] png){
  using var stream=new InMemoryRandomAccessStream();
  using(var writer=new DataWriter(stream)){
   writer.WriteBytes(png);
   await writer.StoreAsync();
   writer.DetachStream();
  }
  stream.Seek(0);
  var decoder=await BitmapDecoder.CreateAsync(stream);
  using var image=await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Ignore);
  var engine=OcrEngine.TryCreateFromLanguage(new Windows.Globalization.Language("en-US"))??OcrEngine.TryCreateFromUserProfileLanguages()??throw new InvalidOperationException();
  var result=await engine.RecognizeAsync(image);
  var rows=Enumerable.Repeat("",15).ToArray();
  foreach(var word in result.Lines.SelectMany(l=>l.Words).OrderBy(w=>w.BoundingRect.X)){
   int i=(int)((word.BoundingRect.Y+word.BoundingRect.Height/2)*15/image.PixelHeight);
   if(i>=0&&i<15)rows[i]+=" "+word.Text;
  }
  return rows;
 }
}
