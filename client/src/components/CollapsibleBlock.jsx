import PropTypes from "prop-types";
import { FaChevronDown } from "react-icons/fa";
import "../styles/collapsible-block.css";

/**
 * A section of a long form that can fold away. The header always shows the title and a one-line
 * summary of what is inside, so folding never hides what was chosen. The body is not rendered
 * while folded. Controlled: the parent owns `open`.
 */
export default function CollapsibleBlock({ id, title, summary, icon = null, open, onToggle, children }) {
  const bodyId = `${id}-body`;
  return (
    <div className={`cb ${open ? "is-open" : ""}`}>
      <h2 className="cb__title" id={`${id}-title`}>
        <button type="button" className="cb__head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
          {icon && <span className="cb__icon" aria-hidden="true">{icon}</span>}
          <span className="cb__text">
            <span className="cb__name">{title}</span>
            {summary && <span className="cb__summary">{summary}</span>}
          </span>
          <FaChevronDown className="cb__chevron" aria-hidden="true" />
        </button>
      </h2>
      {open && (
        <div id={bodyId} className="cb__body" role="region" aria-labelledby={`${id}-title`}>
          {children}
        </div>
      )}
    </div>
  );
}

CollapsibleBlock.propTypes = {
  id: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  summary: PropTypes.string,
  icon: PropTypes.node,
  open: PropTypes.bool.isRequired,
  onToggle: PropTypes.func.isRequired,
  children: PropTypes.node,
};
