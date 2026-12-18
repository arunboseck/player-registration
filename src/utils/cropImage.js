// Canvas-based helper that turns a source image + the pixel crop area
// reported by react-easy-crop into a cropped JPEG data URL. Used wherever
// a user adjusts (pan/zoom) an uploaded photo before it's saved/uploaded.

const createImage = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', (error) => reject(error));
    image.crossOrigin = 'anonymous';
    image.src = url;
  });

/**
 * @param {string} imageSrc - data URL or object URL of the source image
 * @param {{x:number,y:number,width:number,height:number}} croppedAreaPixels
 * @param {number} outputSize - square output size in pixels (default 600)
 * @returns {Promise<string>} JPEG data URL of the cropped image
 */
export const getCroppedImage = async (imageSrc, croppedAreaPixels, outputSize = 600) => {
  const image = await createImage(imageSrc);
  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');

  ctx.drawImage(
    image,
    croppedAreaPixels.x,
    croppedAreaPixels.y,
    croppedAreaPixels.width,
    croppedAreaPixels.height,
    0,
    0,
    outputSize,
    outputSize
  );

  return canvas.toDataURL('image/jpeg', 0.92);
};
