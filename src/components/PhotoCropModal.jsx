import { useState, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import { getCroppedImage } from '../utils/cropImage';
import './PhotoCropModal.css';

/**
 * Lets the user pan/zoom an uploaded photo within a square crop frame before
 * it's saved. `imageSrc` is the raw uploaded image (data URL); `onSave`
 * receives the cropped square JPEG data URL; `onCancel` discards the upload.
 */
const PhotoCropModal = ({ imageSrc, onSave, onCancel }) => {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
  const [saving, setSaving] = useState(false);

  const onCropComplete = useCallback((_croppedArea, croppedAreaPixelsValue) => {
    setCroppedAreaPixels(croppedAreaPixelsValue);
  }, []);

  const handleSave = async () => {
    if (!croppedAreaPixels) return;
    setSaving(true);
    try {
      const croppedDataUrl = await getCroppedImage(imageSrc, croppedAreaPixels);
      onSave(croppedDataUrl);
    } catch (err) {
      console.error('Photo crop failed:', err);
      onCancel();
    } finally {
      setSaving(false);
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
