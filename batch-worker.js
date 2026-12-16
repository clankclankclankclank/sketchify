importScripts('renderer.js');
self.onmessage = async ({data:{file,settings}}) => {
  let image;
  try {
    image = await createImageBitmap(file);
    const canvas = new OffscreenCanvas(1,1);
    drawSketch(image,settings,canvas,Math.min(2200,settings.quality));
    self.postMessage({blob:await canvas.convertToBlob({type:'image/png'})});
  } catch (error) {
    self.postMessage({error:file.name+' · '+error.message});
  } finally {
    image?.close();
  }
};
