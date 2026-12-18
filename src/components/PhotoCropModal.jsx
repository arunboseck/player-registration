import { useState, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import { getCroppedImage, removeImageBackground } from '../utils/cropImage';
import './PhotoCropModal.css';

/**
 * Lets the user pan/zoom an uploaded photo within a square crop frame before
 * it's saved. `imageSrc` is the raw uploaded image (data URL); `onSave`
 * receives the final square JPEG data URL (background removed if the user
 * opted in); `onCancel` discards the upload.
 */
const PhotoCropModal = ({ imageSrc, onSave, onCancel }) => {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
  const [removeBg, setRemoveBg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusText, setStatusText] = useState('');

  const onCropComplete = useCallback((_croppedArea, croppedAreaPixelsValue) => {
    setCroppedAreaPixels(croppedAreaPixelsValue);
  }, []);

  const handleSave = async () => {
    if (!croppedAreaPixels) return;
    setSaving(true);
    try {
      let finalDataUrl = await getCroppedImage(imageSrc, croppedAreaPixels);

      if (removeBg) {
        setStatusText('Removing background... this can take a few seconds.');
        try {
          finalDataUrl = await removeImageBackground(finalDataUrl);
        } catch (bgError) {
          console.error('Background removal failed, using cropped photo instead:', bgError);
          alert('Could not remove the background (the AI model failed to load). Saving the cropped photo without background removal instead.');
        }
      }

      onSave(finalDataUrl);
    } catch (err) {
      console.error('Photo crop failed:', err);
      onCancel();
    } finally {
      setSaving(false);
      setStatusText('');
    }
  };

  return (
    <div className="photo-crop-overlay">
      <div className="photo-crop-modal">
        <h3 className="photo-crop-title">Adjust Your Photo</h3>
        <p className="photo-crop-hint">Drag to reposition, use the slider to zoom in/out.</p>

        <div className="photo-crop-area">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={1}
            cropShape="rect"
            showGrid={true}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onCropComplete}
          />
        </div>

        <div className="photo-crop-zoom-row">
          <span className="photo-crop-zoom-icon">−</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="photo-crop-zoom-slider"
          />
          <span className="photo-crop-zoom-icon">+</span>
        </div>

        <label className="photo-crop-bg-toggle">
          <input
            type="checkbox"
            checked={removeBg}
            onChange={(e) => setRemoveBg(e.target.checked)}
            disabled={saving}
          />
          <span>Remove background (replace with plain white)</span>
        </label>

        {saving && statusText && (
          <p className="photo-crop-status">{statusText}</p>
        )}

        <div className="photo-crop-actions">
          <button type="button" className="photo-crop-btn photo-crop-btn-cancel" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="photo-crop-btn photo-crop-btn-save" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save Photo'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PhotoCropModal;
