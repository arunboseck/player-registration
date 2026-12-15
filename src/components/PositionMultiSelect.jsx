import { useState, useRef, useEffect } from 'react';
import './PositionMultiSelect.css';

/**
 * A dropdown with checkboxes for picking one or more playing positions.
 * Looks/behaves like a normal selectbox (closed by default, opens a panel
 * on click) instead of a native multi-select <select multiple>, which
 * renders as an always-open listbox with no visual affordance of being
 * a selectbox.
 */
const PositionMultiSelect = ({ options, value = [], onChange, placeholder = 'Select Playing Position' }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleOption = (optionValue) => {
    if (value.includes(optionValue)) {
      onChange(value.filter((v) => v !== optionValue));
    } else {
      onChange([...value, optionValue]);
    }
  };

  const selectedLabels = options
    .filter((o) => value.includes(o.value))
    .map((o) => o.label);

  return (
    <div className="position-select" ref={containerRef}>
      <button
        type="button"
        className={`position-select-trigger${open ? ' open' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className={selectedLabels.length ? '' : 'position-select-placeholder'}>
          {selectedLabels.length ? selectedLabels.join(', ') : placeholder}
        </span>
        <span className="position-select-arrow">▾</span>
      </button>

      {open && (
        <div className="position-select-panel">
          {options.map((option) => (
            <label key={option.value} className="position-select-option">
              <input
                type="checkbox"
                checked={value.includes(option.value)}
                onChange={() => toggleOption(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
};

export default PositionMultiSelect;
