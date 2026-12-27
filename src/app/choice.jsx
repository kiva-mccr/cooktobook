// Notes: choice.jsx.md
import { useId } from 'preact/hooks'

/** `options` maps values to names. With `many`, `value` is a list. */
export function Choice({ label, options, value, onChange, many = false }) {
  const name = useId()
  const flip = (one) => (value.includes(one) ? value.filter((v) => v !== one) : [...value, one])
  return (
    <div class="choices" role={many ? 'group' : 'radiogroup'} aria-label={label}>
      {Object.entries(options).map(([one, text]) => (
        <label key={one}>
          <input
            type={many ? 'checkbox' : 'radio'}
            name={name}
            checked={many ? value.includes(one) : value === one}
            onChange={() => onChange(many ? flip(one) : one)}
          />
          <span>{text}</span>
        </label>
      ))}
    </div>
  )
}
