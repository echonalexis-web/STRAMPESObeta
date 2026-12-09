import PropTypes from "prop-types";
import Avatar from "./Avatar";
import { workExperienceLabel } from "../utils/profileLabels";
import "../styles/onboarding-profile-preview.css";

const MAX_CHIPS = 8;

// Which wizard step holds each section, for the "Edit" links.
const STEPS = { industries: 2, skills: 3, preferences: 4, background: 5 };

const clean = (list) => (Array.isArray(list) ? list.map((item) => String(item ?? "").trim()).filter(Boolean) : []);

function Chips({ items, empty }) {
  if (!items.length) return <span className="opp__empty">{empty}</span>;
  const shown = items.slice(0, MAX_CHIPS);
  return (
    <ul className="opp__chips">
      {shown.map((item) => <li key={item}>{item}</li>)}
      {items.length > shown.length && <li className="opp__more">+{items.length - shown.length} more</li>}
    </ul>
  );
}
Chips.propTypes = { items: PropTypes.arrayOf(PropTypes.string).isRequired, empty: PropTypes.string.isRequired };

function Section({ title, step, onEdit, children }) {
  return (
    <section className="opp__section">
      <div className="opp__section-head">
        <h4>{title}</h4>
        {onEdit && <button type="button" className="opp__edit" onClick={() => onEdit(step)}>Edit</button>}
      </div>
      {children}
    </section>
  );
}
Section.propTypes = { title: PropTypes.string.isRequired, step: PropTypes.number, onEdit: PropTypes.func, children: PropTypes.node };

/**
 * "How your profile will look" panel on the last onboarding step. Read-only: it shows what
 * the person has entered so far (name, headline, place, skills, industries, background) with
 * a placeholder wherever something is still missing and an Edit link back to that step.
 * Contact details, birth date and ID numbers are deliberately not shown.
 */
export default function OnboardingProfilePreview({ user, form, skills, preferredIndustries, onEditStep }) {
  const name = [form.firstName, form.middleName, form.surname, form.suffix].map((part) => String(part ?? "").trim()).filter(Boolean).join(" ") || user?.name || "Your name";
  const occupations = clean(form.preferredOccupations);
  const place = [form.presentAddress?.municipality, form.presentAddress?.province].filter(Boolean).join(", ");
  const experience = workExperienceLabel(form.workExperience);
  const headline = occupations[0] || "Add the job you are looking for";
  const facts = [
    form.educationalAttainment ? { label: "Education", value: form.educationalAttainment } : null,
    experience ? { label: "Experience", value: experience } : null,
    form.availabilityStatus ? { label: "Availability", value: form.availabilityStatus } : null,
  ].filter(Boolean);

  return (
    <section className="opp" aria-labelledby="opp-title">
      <h3 id="opp-title" className="opp__title">How your profile will look</h3>
      <p className="opp__lede">A quick look at what employers will see. You can change anything later from your profile.</p>

      <div className="opp__card">
        <header className="opp__header">
          <Avatar size={72} name={name} photo={user?.profileImage} preset={user?.avatarPreset} />
          <div className="opp__identity">
            <strong className="opp__name">{name}</strong>
            <span className={`opp__headline ${occupations[0] ? "" : "opp__empty"}`}>{headline}</span>
            <span className={`opp__place ${place ? "" : "opp__empty"}`}>{place || "Add where you live"}</span>
          </div>
        </header>

        {occupations.length > 1 && (
          <Section title="Looking for" step={STEPS.preferences} onEdit={onEditStep}>
            <Chips items={occupations} empty="" />
          </Section>
        )}

        <Section title="Skills" step={STEPS.skills} onEdit={onEditStep}>
          <Chips items={clean(skills)} empty="No skills added yet" />
        </Section>

        <Section title="Preferred industries" step={STEPS.industries} onEdit={onEditStep}>
          <Chips items={clean(preferredIndustries)} empty="No industries picked yet" />
        </Section>

        <Section title="Background" step={STEPS.background} onEdit={onEditStep}>
          {facts.length ? (
            <dl className="opp__facts">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <span className="opp__empty">Nothing added yet</span>
          )}
        </Section>
      </div>
    </section>
  );
}

OnboardingProfilePreview.propTypes = {
  user: PropTypes.object,
  form: PropTypes.object.isRequired,
  skills: PropTypes.arrayOf(PropTypes.string),
  preferredIndustries: PropTypes.arrayOf(PropTypes.string),
  onEditStep: PropTypes.func,
};
