import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { alphabetize } from "../utils/alphabetize";
import { useScrollTopOnChange } from "../hooks/useScrollTopOnChange";
import CountryFlag from "../components/CountryFlag";
import PlaceCombobox from "../components/PlaceCombobox";
import TextAreaField from "../components/TextAreaField";
import { usePlaceIndex, addressTextInvalid } from "../hooks/usePlaceIndex";
import "../styles/place-combobox.css";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { authAPI, jobseekerDocumentAPI, verificationAPI, governmentIdAPI } from "../services/api";
import "../styles/profile.css";
import { FaUser, FaEnvelope, FaPhone, FaBriefcase, FaBuilding, FaMapMarkerAlt, FaCalendarAlt, FaUserGraduate, FaFileAlt, FaIdCard, FaTimes, FaPlus, FaSave, FaArrowLeft, FaMagic } from "react-icons/fa";
import LocationSelect from "../components/LocationSelect";
import LocationAutosuggest from "../components/LocationAutosuggest";
import Autosuggest from "../components/Autosuggest";
import { NATIONALITIES, CIVIL_SERVICE_ELIGIBILITIES, PRC_PROFESSIONS } from "../data/profileSuggestions";
import SearchableDropdown from "../components/SearchableDropdown";
import FileDropzone from "../components/FileDropzone";
import EmailChangeCard from "../components/EmailChangeCard";
import { useToast, useConfirm } from "../components/feedback/context";
import { SUGGESTED_SKILLS, INDUSTRY_SKILLS } from "../data/skills";
import { canonicalList, canonicalSkillLabel, sameSkill } from "../utils/skillCatalog";
import { usePersistentState } from "../hooks/usePersistentState";
import HeightInput from "../components/HeightInput";
import WeightInput from "../components/WeightInput";
import { parseLocationValue } from "../utils/locationParser";
import marinduqueSchools from "../data/marinduque_schools.json";
import collegeCourses from "../data/philippine_college_courses.json";
import PH_JOB_TITLES from "../data/ph_job_titles_complete.json";
import { WORKFORCE_SIZE_OPTIONS } from "../data/employerProfile";
import { JOB_TYPES as JOB_TYPES_FALLBACK, JOB_TYPE_LABELS, WORK_NATURE_OPTIONS } from "../constants/jobTypes";
import PreferencePills from "../components/PreferencePills";
import { GOVERNMENT_ID_TYPES as GOVERNMENT_ID_TYPES_FALLBACK, GOVERNMENT_ID_TYPE_OTHER } from "../constants/governmentIdTypes";
import IdOcrReview from "../components/IdOcrReview";
import { VALID_INDUSTRIES as INDUSTRY_OPTIONS_FALLBACK } from "../constants/industries";
import { useSystemOptions } from "../hooks/useSystemOptions";
import { GENDER_OPTIONS } from "../constants/gender";
import { CIVIL_STATUS_OTHER } from "../constants/civilStatus";
import { UNEMPLOYMENT_REASON_OPTIONS } from "../constants/unemploymentReasons";
import { OTHERS } from "../constants/nsrpOptions";
import TwentyFirstCenturySkills from "../components/nsrp/TwentyFirstCenturySkills";
import TechnicalSkillsInformal from "../components/nsrp/TechnicalSkillsInformal";
import JobPreferenceRows from "../components/nsrp/JobPreferenceRows";
import LanguageCertifications from "../components/nsrp/LanguageCertifications";
import ActivelyLookingFields from "../components/nsrp/ActivelyLookingFields";
import NsrpConsent from "../components/nsrp/NsrpConsent";
import { NsrpFieldset, YesNoPills } from "../components/nsrp/shared";
import {
  buildRev3Payload,
  seedJobPreferences,
  educationOptionsFor,
  civilStatusOptionsFor,
  appointmentStatusOptionsFor,
  sortWorkHistory,
  endedOverTenYearsAgo,
  monthValue,
} from "../utils/onboardingRev3";
import { totalExperienceMonths, formatExperience } from "../utils/workExperience";
import { alphabetical } from "../utils/sortOptions";
import GovernmentIdSection from "../components/GovernmentIdSection";
import GovernmentIdNumbersField from "../components/GovernmentIdNumbersField";
import { emptyGovernmentId, normalizeGovernmentId, getGovernmentIdErrors, buildGovernmentIdForm } from "../utils/governmentIdForm";
import EligibilityExamDate from "../components/EligibilityExamDate";
import { FieldError } from "../components/FormField";
import { isCseEligibility, isListedExamDate, sanitizeRating, ratingError, ratingFieldName, RATING_FIELD_PREFIX, RATING_PLACEHOLDER } from "../utils/eligibilityFields";
import { ariaFor } from "../utils/formErrors";
import LanguageProficiencyTable from "../components/LanguageProficiencyTable";
import PhoneInput from "../components/PhoneInput";
import { useFieldErrors } from "../hooks/useFieldErrors";
import { mapServerError } from "../utils/formErrors";
import { getProfileFormErrors, firstErrorTab, PROFILE_FIELD_ORDER, PROFILE_FIELD_TABS } from "../utils/profileFormErrors";
import { ELIGIBILITY_NAME_FIELD_PREFIX, eligibilityNameFieldName } from "../utils/nsrpRev3Errors";
import DateField from "../components/forms/DateField";
import { useSortOnSectionLeave } from "../hooks/useSortOnSectionLeave";
import { todayIso } from "../utils/dateField";
import { currentMonthIso, workHistoryFromField, workHistoryToField, trainingFromField, trainingToField, WORK_HISTORY_FROM_PREFIX, WORK_HISTORY_TO_PREFIX, TRAINING_FROM_PREFIX, TRAINING_TO_PREFIX } from "../utils/workHistoryDates";
import {
  WORK_EXPERIENCE_OPTIONS,
  EMPLOYMENT_STATUS_NOT_APPLICABLE,
  EMPLOYMENT_STATUS_PREFER_NOT_TO_SAY,
  optionLabel,
} from "../constants/profileOptions";
import { emptyLanguageRow, migrateLegacyLanguages } from "../utils/languageProficiency";
import {
  OFFICE_TYPE_OPTIONS,
  CLASSIFICATION_TYPE_OPTIONS,
  CLASSIFICATION_SUBTYPE_OPTIONS,
} from "../constants/employerClassification";
import { getToken, setToken as storeToken } from "../utils/authStorage";
import PasswordField from "../components/PasswordField";


const RELIGIONS = alphabetical([
  "Roman Catholic", "Islam", "Iglesia ni Cristo", "Evangelical", "Aglipayan (Philippine Independent Church)",
  "Seventh-day Adventist", "United Church of Christ in the Philippines (UCCP)", "Bible Baptist Church",
  "Jehovah's Witnesses", "Members Church of God International (Ang Dating Daan)", "United Pentecostal Church",
  "Church of Jesus Christ of Latter-day Saints", "Baptist", "United Methodist Church", "Born Again Christian",
  "Buddhist", "Philippine Benevolent Missionaries Association (PBMA)", "Others",
]);

// Rev 3 levels plus the legacy values an older profile may still hold.
const SCHOOL_LEVEL_MAP = {
  "Elementary Level": "elementary_schools",
  "Elementary Graduate": "elementary_schools",
  "High School Level": "secondary_schools",
  "High School Graduate": "secondary_schools",
  "Senior High School Graduate": "secondary_schools",
  "Vocational / TESDA": "technical_vocational_schools",
  "College Level": "universities_colleges",
  "College Undergraduate": "universities_colleges",
  "College Graduate": "universities_colleges",
  "Post Graduate": "universities_colleges",
  "Master's Degree": "universities_colleges",
  "Doctorate": "universities_colleges",
};

const getSchoolOptions = (attainment) => {
  const key = SCHOOL_LEVEL_MAP[attainment];
  if (!key || !marinduqueSchools[key]) return [];
  return marinduqueSchools[key].map((s) => s.name);
};

const COURSE_ATTAINMENTS = ["Vocational / TESDA", "College Level", "College Undergraduate", "College Graduate", "Post Graduate", "Master's Degree", "Doctorate"];
const COURSE_CATEGORIES = collegeCourses.categories || {};
const VOCATIONAL_COURSES = COURSE_CATEGORIES["Technical-Vocational (TESDA) Programs"] || [];
const ALL_COURSES_FLAT = collegeCourses.all_courses_flat || [];
const COURSE_UNKNOWN_VALUE = "Undecided / Not sure yet";
const TECH_VOC_INSTITUTIONS = alphabetize((marinduqueSchools.technical_vocational_schools || []).map((s) => s.name));
const OTHER_OPTION = "__other__";
// Error names that carry a row number, per repeating list (see removeListItem).
const ROW_ERROR_PREFIXES = {
  eligibilities: [RATING_FIELD_PREFIX, ELIGIBILITY_NAME_FIELD_PREFIX],
  workHistory: [WORK_HISTORY_FROM_PREFIX, WORK_HISTORY_TO_PREFIX],
  vocationalTrainings: [TRAINING_FROM_PREFIX, TRAINING_TO_PREFIX],
};

// Shared by the always-visible grid (desktop) and the picker modal (mobile)
// so both stay in sync with a single source of truth for the button markup.
function IndustryPillsGrid({ options, selected, onToggle, disabled }) {
  return (
    <div className="industry-pills-grid">
      {options.map((ind) => (
        <button
          key={ind}
          type="button"
          className={`industry-pill ${selected.includes(ind) ? "active" : ""}`}
          onClick={() => onToggle(ind)}
          disabled={disabled}
        >
          {ind}
        </button>
      ))}
    </div>
  );
}

// Shared by the always-visible rows (desktop) and the picker modal (mobile).
function SkillSuggestions({ industrySuggestions, genericSuggestions, onAdd }) {
  return (
    <>
      {industrySuggestions.length > 0 && (
        <>
          <span className="suggestion-caption">Recommended for your industry:</span>
          <div className="suggestions-row">
            {industrySuggestions.map((skill) => (
              <button key={skill} type="button" className="suggestion-chip suggestion-chip-recommended" onClick={() => onAdd(skill)}>
                + {skill}
              </button>
            ))}
          </div>
        </>
      )}
      {genericSuggestions.length > 0 && (
        <>
          <span className="suggestion-caption">All skills:</span>
          <div className="suggestions-row">
            {genericSuggestions.map((skill) => (
              <button key={skill} type="button" className="suggestion-chip" onClick={() => onAdd(skill)}>
                + {skill}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

// Initial empty state for formData
// NSRP Form 1 Rev 3 brings the PWD "Others, specify" choice back (revision item 4 had
// removed it), so a stored "Others" is kept as is.
const asList = (value) => (Array.isArray(value) ? value : []);
const asYesNo = (value) => (typeof value === "boolean" ? value : null);
const asText = (value) => (typeof value === "string" ? value : "");

// The Rev 3 fields of the form, from a saved profile or from stored form state.
// Shared by the load path and by normalizeFormData so both give the same shape
// (the unsaved-changes check compares them). Unanswered yes/no stay null.
const rev3FormFields = (source) => {
  const certs = source?.languageCertifications || {};
  return {
    // Rows from the legacy preferredOccupations list when the profile has no rows yet.
    jobPreferences: seedJobPreferences({
      jobPreferences: asList(source?.jobPreferences),
      preferredOccupations: source?.preferredOccupations,
    }).map((row) => ({ occupation: asText(row?.occupation), industry: asText(row?.industry) })),
    currentlyInSchool: asYesNo(source?.currentlyInSchool),
    awardsHonors: asText(source?.awardsHonors),
    currentlyInTraining: asYesNo(source?.currentlyInTraining),
    languageCertifications: {
      tests: asList(certs.tests),
      othersLabel: asText(certs.othersLabel),
      validityDate: certs.validityDate ? String(certs.validityDate).slice(0, 10) : "",
    },
    dialects: asList(source?.dialects),
    dialectOther: asText(source?.dialectOther),
    twentyFirstCenturySkills: asList(source?.twentyFirstCenturySkills),
    technicalSkillsInformal: asList(source?.technicalSkillsInformal),
    technicalSkillsOther: asText(source?.technicalSkillsOther),
    activelyLookingForWork: asYesNo(source?.activelyLookingForWork),
    lookingDuration: asText(source?.lookingDuration),
    willingToWorkImmediately: asYesNo(source?.willingToWorkImmediately),
    availableWhen: asText(source?.availableWhen),
  };
};

const initialFormData = {
  name: "",
  surname: "",
  firstName: "",
  middleName: "",
  suffix: "",
  email: "",
  about: "",
  phone: "",
  address: "",
  dateOfBirth: "",
  gender: "",
  civilStatus: "",
  civilStatusOther: "",
  placeOfBirth: "",
  citizenship: "",
  height: "",
  heightUnit: "cm",
  weight: "",
  weightUnit: "kg",
  religion: "",
  sssGsisNo: "",
  pagibigNo: "",
  philhealthNo: "",
  governmentIdType: "",
  governmentIdNumber: "",
  governmentIdTypeOther: "",
  landline: "",
  mobileSecondary: "",
  presentAddress: { street: "", barangay: "", municipality: "", province: "", region: "" },
  permanentAddress: { street: "", barangay: "", municipality: "", province: "", region: "" },
  disability: [],
  disabilityOther: "",
  is4psBeneficiary: false,
  _4psHouseholdId: "",
  isOfw: false,
  isRepatriated: false,
  repatriationIntent: "",
  passportNo: "",
  passportExpiryDate: "",
  employmentStatus: "",
  employmentType: "",
  unemploymentReason: "",
  laidoffCountry: "",
  desiredJobTitle: "",
  preferredOccupations: [],
  preferredWorkLocationLocal: [],
  preferredWorkLocationOverseas: [],
  preferredJobTypes: [],
  preferredWorkNature: [],
  expectedSalaryMin: "",
  expectedSalaryMax: "",
  workExperience: "",
  educationalAttainment: "",
  schoolAttended: "",
  schoolAttendedOther: "",
  course: "",
  yearGraduated: "",
  // English and Filipino are fixed; every other language or dialect is a row in otherLanguages.
  languageProficiency: {
    English: emptyLanguageRow(),
    Filipino: emptyLanguageRow(),
  },
  otherLanguages: [],
  workHistory: [],
  vocationalTrainings: [],
  eligibilities: [],
  professionalLicenses: [],
  availabilityStatus: "",
  companyName: "",
  industry: "",
  companySize: "",
  website: "",
  companyDescription: "",
  businessAddress: "",
  tradeName: "",
  acronym: "",
  tin: "",
  officeType: "",
  employerClassificationType: "",
  employerClassificationSubtype: "",
  totalWorkforceSize: "",
  ownerName: "",
  contactPersonName: "",
  contactPersonPosition: "",
  fax: "",
  businessAddressStructured: { street: "", barangay: "", municipality: "", province: "", region: "" },
  ...rev3FormFields(null),
};

// Maps a merged (user + role profile) API object onto the flat formData shape.
// Shared by the initial fetch-on-mount load and the post-submit refresh.
const mapMergedToFormData = (merged) => ({
  ...initialFormData,
  name: merged.name || "",
  surname: merged.surname || "",
  firstName: merged.firstName || "",
  middleName: merged.middleName || "",
  suffix: merged.suffix || "",
  email: merged.email || "",
  about: merged.about || "",
  phone: merged.phone || "",
  address: merged.address || "",
  businessAddress: merged.businessAddress || merged.address || "",
  dateOfBirth: merged.dateOfBirth ? String(merged.dateOfBirth).slice(0, 10) : "",
  gender: merged.gender || "",
  desiredJobTitle: merged.desiredJobTitle || "",
  preferredOccupations: Array.isArray(merged.preferredOccupations) ? merged.preferredOccupations : [],
  preferredWorkLocationLocal: Array.isArray(merged.preferredWorkLocationLocal) ? merged.preferredWorkLocationLocal : [],
  preferredWorkLocationOverseas: Array.isArray(merged.preferredWorkLocationOverseas) ? merged.preferredWorkLocationOverseas : [],
  preferredJobTypes: Array.isArray(merged.preferredJobTypes) ? merged.preferredJobTypes : [],
  preferredWorkNature: Array.isArray(merged.preferredWorkNature) ? merged.preferredWorkNature : [],
  expectedSalaryMin: merged.expectedSalaryMin ?? "",
  expectedSalaryMax: merged.expectedSalaryMax ?? "",
  workExperience: merged.workExperience || "",
  educationalAttainment: merged.educationalAttainment || "",
  schoolAttended: merged.schoolAttended || "",
  schoolAttendedOther: merged.schoolAttendedOther || "",
  course: merged.course || "",
  yearGraduated: merged.yearGraduated || "",
  languageProficiency: {
    English: { ...emptyLanguageRow(), ...(merged.languageProficiency?.English || {}) },
    Filipino: { ...emptyLanguageRow(), ...(merged.languageProficiency?.Filipino || {}) },
  },
  // A profile saved before this change holds the old "Others" row and the Step 6 dialects: they are folded
  // into rows here (dialects become Speak + Understand rows). A profile that has rows keeps them as they are.
  otherLanguages: migrateLegacyLanguages(merged),
  workHistory: Array.isArray(merged.workHistory) ? merged.workHistory : [],
  vocationalTrainings: Array.isArray(merged.vocationalTrainings) ? merged.vocationalTrainings : [],
  eligibilities: Array.isArray(merged.eligibilities) ? merged.eligibilities : [],
  professionalLicenses: Array.isArray(merged.professionalLicenses) ? merged.professionalLicenses : [],
  availabilityStatus: merged.availabilityStatus || "",
  companyName: merged.companyName || "",
  industry: merged.industry || "",
  companySize: merged.companySize || "",
  website: merged.website || "",
  companyDescription: merged.companyDescription || "",
  civilStatus: merged.civilStatus || "",
  civilStatusOther: merged.civilStatusOther || "",
  placeOfBirth: merged.placeOfBirth || "",
  citizenship: merged.citizenship || "",
  height: merged.height || "",
  // item 3: default sensibly ("cm"/"kg") for existing records saved before
  // these unit fields existed, since merged.heightUnit/weightUnit will be
  // undefined for them.
  heightUnit: merged.heightUnit || "cm",
  weight: merged.weight || "",
  weightUnit: merged.weightUnit || "kg",
  religion: merged.religion || "",
  sssGsisNo: merged.sssGsisNo || "",
  pagibigNo: merged.pagibigNo || "",
  philhealthNo: merged.philhealthNo || "",
  governmentIdType: merged.governmentIdType || "",
  governmentIdNumber: merged.governmentIdNumber || "",
  governmentIdTypeOther: merged.governmentIdTypeOther || "",
  landline: merged.landline || "",
  mobileSecondary: merged.mobileSecondary || "",
  presentAddress: merged.presentAddress || { street: "", barangay: "", municipality: "", province: "", region: "" },
  permanentAddress: merged.permanentAddress || { street: "", barangay: "", municipality: "", province: "", region: "" },
  disability: asList(merged.disability),
  disabilityOther: merged.disabilityOther || "",
  is4psBeneficiary: merged.is4psBeneficiary || false,
  _4psHouseholdId: merged._4psHouseholdId || "",
  isOfw: merged.isOfw || false,
  isRepatriated: merged.isRepatriated || false,
  repatriationIntent: merged.repatriationIntent || "",
  passportNo: merged.passportNo || "",
  passportExpiryDate: merged.passportExpiryDate ? String(merged.passportExpiryDate).slice(0, 10) : "",
  employmentStatus: merged.employmentStatus || "",
  employmentType: merged.employmentType || "",
  unemploymentReason: merged.unemploymentReason || "",
  laidoffCountry: merged.laidoffCountry || "",
  tradeName: merged.tradeName || "",
  acronym: merged.acronym || "",
  tin: merged.tin || "",
  officeType: merged.officeType || "",
  employerClassificationType: merged.employerClassification?.type || "",
  employerClassificationSubtype: merged.employerClassification?.subtype || "",
  totalWorkforceSize: merged.totalWorkforceSize || "",
  ownerName: merged.ownerName || "",
  contactPersonName: merged.contactPersonName || "",
  contactPersonPosition: merged.contactPersonPosition || "",
  fax: merged.fax || "",
  businessAddressStructured: merged.businessAddressStructured || { street: "", barangay: "", municipality: "", province: "", region: "" },
  ...rev3FormFields(merged),
});

// Fields where AuthContext's `user` — already hydrated with the account's
// real data by the time this page mounts in the normal navigation flow — is
// trusted as a fallback whenever the persisted draft has left the field
// blank. Without this, a stale *empty* draft cached in localStorage from an
// earlier visit (e.g. one that happened before onboarding was completed, or
// while the profile fetch below raced the app's own auth hydration) would
// silently keep masking real data forever: the "always populate from the
// API on mount" fetch only overwrites the draft if and when it resolves,
// and by then the blank values have often already been shown/saved.
const IDENTITY_FALLBACK_FIELDS = [
  "name", "surname", "firstName", "middleName", "suffix",
  "email", "phone", "address", "businessAddress",
  "companyName", "industry", "companySize", "website", "companyDescription",
  "desiredJobTitle", "workExperience", "educationalAttainment", "availabilityStatus",
];
const fillBlanksFromUser = (data, userSource) => {
  if (!userSource) return data;
  const filled = { ...data };
  for (const field of IDENTITY_FALLBACK_FIELDS) {
    if (!filled[field] && userSource[field]) {
      filled[field] = userSource[field];
    }
  }
  if (!filled.businessAddress && userSource.address) {
    filled.businessAddress = userSource.address;
  }
  return filled;
};

const getInitialPersisted = () => ({
  formData: { ...initialFormData },
  skills: [],
  preferredIndustries: [],
  industryPreferenceLevel: "flexible",
  activeTab: "profile",
});

export default function EditProfile() {
  const { t, i18n } = useTranslation();
  const placeIndex = usePlaceIndex();
  const { user, login, setToken } = useContext(AuthContext);
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isEmployer = user?.role === "employer";
  const dobLocked = Boolean(user?.dateOfBirth);
  const isSuperadmin = user?.role === "superadmin";
  // The superadmin shares the admin's minimal edit form (name, phone, password) —
  // no NSRP / career / documents tabs.
  const isAdmin = user?.role === "admin" || isSuperadmin;

  // Admin-maintainable catalogs (item 11) — live from the server, with the
  // old hardcoded lists as a fallback for first paint / offline.
  const { options: JOB_TYPES } = useSystemOptions("jobType", { fallback: JOB_TYPES_FALLBACK });
  const { options: GOVERNMENT_ID_TYPES } = useSystemOptions("governmentIdType", {
    fallback: GOVERNMENT_ID_TYPES_FALLBACK,
  });
  // Used for both the jobseeker preferred-industries pills and the employer
  // "Industry / Sector" select below — previously two independently
  // hardcoded lists (one of them never alphabetized); now one live source.
  const { options: INDUSTRY_OPTIONS } = useSystemOptions("industry", { fallback: INDUSTRY_OPTIONS_FALLBACK });

  // Persistent state
  const normalizeFormData = (data) => {
    return {
      ...initialFormData,
      ...data,
      presentAddress: { ...initialFormData.presentAddress, ...(data?.presentAddress || {}) },
      permanentAddress: { ...initialFormData.permanentAddress, ...(data?.permanentAddress || {}) },
      businessAddressStructured: { ...initialFormData.businessAddressStructured, ...(data?.businessAddressStructured || {}) },
      disability: asList(data?.disability),
      preferredOccupations: Array.isArray(data?.preferredOccupations) ? data.preferredOccupations : [],
      preferredWorkLocationLocal: Array.isArray(data?.preferredWorkLocationLocal) ? data.preferredWorkLocationLocal : [],
      preferredWorkLocationOverseas: Array.isArray(data?.preferredWorkLocationOverseas) ? data.preferredWorkLocationOverseas : [],
      preferredJobTypes: Array.isArray(data?.preferredJobTypes) ? data.preferredJobTypes : [],
      preferredWorkNature: Array.isArray(data?.preferredWorkNature) ? data.preferredWorkNature : [],
      workHistory: Array.isArray(data?.workHistory) ? data.workHistory : [],
      vocationalTrainings: Array.isArray(data?.vocationalTrainings) ? data.vocationalTrainings : [],
      eligibilities: Array.isArray(data?.eligibilities) ? data.eligibilities : [],
      professionalLicenses: Array.isArray(data?.professionalLicenses) ? data.professionalLicenses : [],
      languageProficiency: {
        English: { ...initialFormData.languageProficiency.English, ...(data?.languageProficiency?.English || {}) },
        Filipino: { ...initialFormData.languageProficiency.Filipino, ...(data?.languageProficiency?.Filipino || {}) },
      },
      otherLanguages: migrateLegacyLanguages(data || {}),
      ...rev3FormFields(data),
    };
  };

  const defaultState = getInitialPersisted();
  // Scoped to the signed-in account — a bare "editProfileState" key would be
  // shared by every account that ever uses this browser, so a different
  // account signing in later could inherit someone else's unsaved edits.
  const currentUserId = user?._id || user?.id || null;
  const [persistedState, setPersistedState] = usePersistentState(
    currentUserId ? `editProfileState_${currentUserId}` : null,
    defaultState
  );

  const safeState = (persistedState && typeof persistedState === 'object' && persistedState.formData)
    ? { ...persistedState, formData: fillBlanksFromUser(normalizeFormData(persistedState.formData), user) }
    : { ...defaultState, formData: fillBlanksFromUser(defaultState.formData, user) };

  const { formData, skills, preferredIndustries, industryPreferenceLevel, activeTab } = safeState;

  // Snapshot of the last-known-saved (server) state, used to detect unsaved
  // changes for the "leave without saving?" prompt below. localStorage keeps
  // every keystroke as a draft regardless, so dirtiness has to be measured
  // against the server, not against that draft.
  const baselineRef = useRef(null);
  const setSavedBaseline = (snapshot) => {
    baselineRef.current = JSON.stringify(snapshot);
  };

  const schoolOptions = useMemo(() => getSchoolOptions(formData.educationalAttainment), [formData.educationalAttainment]);
  const showCourseField = COURSE_ATTAINMENTS.includes(formData.educationalAttainment);
  const courseSuggestions = useMemo(
    () => (formData.educationalAttainment === "Vocational / TESDA" ? VOCATIONAL_COURSES : ALL_COURSES_FLAT),
    [formData.educationalAttainment]
  );
  const courseUnknown = formData.course === COURSE_UNKNOWN_VALUE;
  const toggleCourseUnknown = (checked) => setFormData((prev) => ({ ...prev, course: checked ? COURSE_UNKNOWN_VALUE : "" }));

  const toggleJobType = (jt) => setFormData((prev) => ({
    ...prev,
    preferredJobTypes: prev.preferredJobTypes.includes(jt)
      ? prev.preferredJobTypes.filter((item) => item !== jt)
      : [...prev.preferredJobTypes, jt],
  }));
  const toggleWorkNature = (wn) => setFormData((prev) => ({
    ...prev,
    preferredWorkNature: prev.preferredWorkNature.includes(wn)
      ? prev.preferredWorkNature.filter((item) => item !== wn)
      : [...prev.preferredWorkNature, wn],
  }));

  // "None" and "Prefer not to say" are mutually exclusive with the actual
  // disability types and with each other — selecting one clears the rest.
  const DISABILITY_SENTINELS = ["None", "Prefer not to say"];
  const toggleDisabilityType = (d) => setFormData((prev) => {
    const withoutSentinels = prev.disability.filter((item) => !DISABILITY_SENTINELS.includes(item));
    const next = withoutSentinels.includes(d)
      ? withoutSentinels.filter((item) => item !== d)
      : [...withoutSentinels, d];
    // Unchecking "Others" leaves nothing for the "please specify" text to describe.
    const disabilityOther = next.includes(OTHERS) ? prev.disabilityOther : "";
    return { ...prev, disability: next, disabilityOther };
  });
  const setDisabilitySentinel = (sentinel) => setFormData((prev) => ({
    ...prev,
    disability: prev.disability.includes(sentinel) ? [] : [sentinel],
    disabilityOther: "",
  }));

  const industrySuggestions = useMemo(() => {
    const fromIndustries = preferredIndustries.flatMap((ind) => INDUSTRY_SKILLS[ind] || []);
    const deduped = canonicalList(fromIndustries);
    return deduped.filter((skill) => !skills.some((held) => sameSkill(held, skill)));
  }, [preferredIndustries, skills]);

  // Built-in suggestions plus any skills an admin added in the Dropdown Catalogs.
  const { options: ADMIN_SKILLS } = useSystemOptions("skill");
  const genericSuggestions = useMemo(() => {
    const all = canonicalList([...SUGGESTED_SKILLS, ...ADMIN_SKILLS.filter((skill) => !SUGGESTED_SKILLS.includes(skill))]);
    return all.filter((skill) => !skills.some((held) => sameSkill(held, skill)) && !industrySuggestions.includes(skill));
  }, [skills, industrySuggestions, ADMIN_SKILLS]);
  const setFormData = (updater) => setPersistedState(prev => {
    // Normalize first: a draft saved before a field existed (e.g. languageProficiency)
    // won't have it, and updaters assume it's there.
    const normalizedPrevForm = normalizeFormData(prev.formData);
    const newForm = typeof updater === 'function' ? updater(normalizedPrevForm) : updater;
    return { ...prev, formData: newForm };
  });
  const setSkills = (updater) => setPersistedState(prev => {
    const newVal = typeof updater === 'function' ? updater(prev.skills) : updater;
    return { ...prev, skills: newVal };
  });
  const setPreferredIndustries = (updater) => setPersistedState(prev => {
    const newVal = typeof updater === 'function' ? updater(prev.preferredIndustries) : updater;
    return { ...prev, preferredIndustries: newVal };
  });
  const setIndustryPreferenceLevel = (updater) => setPersistedState(prev => {
    const newVal = typeof updater === 'function' ? updater(prev.industryPreferenceLevel) : updater;
    return { ...prev, industryPreferenceLevel: newVal };
  });
  const setActiveTab = (updater) => setPersistedState(prev => {
    const newVal = typeof updater === 'function' ? updater(prev.activeTab) : updater;
    return { ...prev, activeTab: newVal };
  });
  // The form scrolls inside .editprofile-panel, not the window: each tab opens at its top.
  const panelRef = useRef(null);
  useScrollTopOnChange(panelRef, activeTab);

  // Deep-link support: a link from elsewhere in the app (e.g. the "Why this
  // match?" breakdown on a job's detail page, §A.3) can open this page
  // already on the relevant tab via /profile/edit?tab=career. Runs once on
  // mount only — after that, the tab switcher's own clicks (and the
  // persisted activeTab from a previous visit) own the state, so an open
  // profile page doesn't keep snapping back to the link's tab on every
  // re-render.
  useEffect(() => {
    const requestedTab = searchParams.get("tab");
    if (requestedTab && ["profile", "career", "training", "nsrp", "documents"].includes(requestedTab)) {
      setActiveTab(requestedTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Purely a UI affordance (not persisted) — checking it copies the current
  // Company Profile business address into the structured NSRP fields below;
  // it doesn't keep the two permanently linked, so editing one afterward
  // doesn't silently rewrite the other.
  const [useOnboardingAddress, setUseOnboardingAddress] = useState(false);
  const [resumeFile, setResumeFile] = useState(null);
  const [businessPermitFile, setBusinessPermitFile] = useState(null);
  const [registrationDocFile, setRegistrationDocFile] = useState(null);
  const [existingResume, setExistingResume] = useState("");
  // { percent, filled, total } for jobseekers, null otherwise — sits outside
  // mergeProfileData's {user, profile} merge, so it needs its own state.
  const [profileCompleteness, setProfileCompleteness] = useState(null);
  const [existingBusinessPermit, setExistingBusinessPermit] = useState("");
  const [existingRegistrationDoc, setExistingRegistrationDoc] = useState("");
  const [documentClearFlags, setDocumentClearFlags] = useState({
    resume: false,
    validId: false,
    businessPermit: false,
    registrationDoc: false,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Field-level errors (shared error pattern): phone and secondary mobile today.
  const { errors: fieldErrors, replaceErrors, setFieldError, clearFieldError, focusFirstInvalid } = useFieldErrors();

  // ---- Government ID (own endpoint; editing other profile fields never touches it) ----
  const [govIdValue, setGovIdValue] = useState(emptyGovernmentId);
  const [govIdFiles, setGovIdFiles] = useState({});
  const [govIdExisting, setGovIdExisting] = useState(null);
  const [govIdErrors, setGovIdErrors] = useState({});
  const [govIdSaving, setGovIdSaving] = useState(false);
  const [govIdFileVersion, setGovIdFileVersion] = useState(0);
  const applyGovernmentIdMetadata = (data) => {
    setGovIdExisting(data || null);
    // Start from what is on file; the number stays blank (only its masked form is shown).
    setGovIdValue({ ...emptyGovernmentId(), idType: data?.idType || "", idTypeOther: data?.idTypeOther || "" });
  };
  const reloadGovernmentId = () =>
    governmentIdAPI.get().then(({ data }) => applyGovernmentIdMetadata(data)).catch(() => {});
  useEffect(() => {
    if (user?.role && !["employer", "admin", "superadmin"].includes(user.role)) reloadGovernmentId();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role]);
  const updateGovernmentId = (patch) => {
    setGovIdValue((prev) => ({ ...normalizeGovernmentId(prev), ...patch }));
    setGovIdErrors((prev) => {
      const next = { ...prev };
      Object.keys(patch).forEach((key) => delete next[key]);
      return next;
    });
  };
  const changeGovernmentIdFile = (side, file) => {
    setGovIdFiles((prev) => ({ ...prev, [side]: file }));
    if (side === "front") setGovIdErrors((prev) => { const next = { ...prev }; delete next.front; return next; });
  };
  const saveGovernmentId = async () => {
    const found = getGovernmentIdErrors(govIdValue, {
      hasFront: Boolean(govIdFiles.front || govIdExisting?.hasFront),
      hasNumber: Boolean(govIdExisting?.idNumberMasked),
    });
    setGovIdErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      window.requestAnimationFrame(() => document.getElementById(`gid-${first}`)?.focus());
      return;
    }
    setGovIdSaving(true);
    try {
      const { data } = await governmentIdAPI.submit(buildGovernmentIdForm(govIdValue, govIdFiles));
      applyGovernmentIdMetadata(data);
      setGovIdFiles({});
      setGovIdFileVersion((n) => n + 1);
      toast.success(data?.status === "pending_review" ? "Government ID saved. A PESO officer will review it." : "Government ID saved.");
    } catch (err) {
      const body = err.response?.data || {};
      if (body.field) setGovIdErrors({ [body.field]: body.message || "Please check this field." });
      toast.error(body.message || "Could not save your government ID.");
    } finally {
      setGovIdSaving(false);
    }
  };
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState("");
  // Set to the new address after an email change succeeds, so we can remind the
  // user to update the email their browser / password manager autofills — a
  // stale saved email is the usual cause of "can't log in" after this edit.
  const [emailChangeNotice, setEmailChangeNotice] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [skillInput, setSkillInput] = useState("");
  // The NSRP certification is a fresh act each time: it lives outside the persisted
  // form state so a stored draft can never show it ticked. nsrpConsentAt is only the
  // server's record of an earlier consent, for the status line.
  const [nsrpConsent, setNsrpConsent] = useState(false);
  const [nsrpConsentAt, setNsrpConsentAt] = useState("");
  // Purely a UI affordance: while ticked, the permanent address follows the present one.
  const [permanentSameAsPresent, setPermanentSameAsPresent] = useState(false);
  const presentAddressKey = JSON.stringify(formData.presentAddress);
  useEffect(() => {
    if (!permanentSameAsPresent) return;
    setFormData((prev) => (
      JSON.stringify(prev.permanentAddress) === JSON.stringify(prev.presentAddress)
        ? prev
        : { ...prev, permanentAddress: { ...prev.presentAddress } }
    ));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permanentSameAsPresent, presentAddressKey]);

  // Rev 3 occupation/industry rows. preferredOccupations follows the occupations so
  // matching and the desired job title keep reading a consistent list.
  const updateJobPreferences = (rows) => {
    const occupations = [...new Set(rows.map((row) => String(row?.occupation || "").trim()).filter(Boolean))];
    setFormData((prev) => ({ ...prev, jobPreferences: rows, preferredOccupations: occupations }));
    clearFieldError("jobPreferences");
  };

  // Work history is kept newest first, but only re-ordered once the person leaves the
  // list (and when saving), never while they are typing a date.
  const sortWorkHistoryNow = () => setFormData((prev) => {
    const sorted = sortWorkHistory(prev.workHistory);
    return sorted.every((entry, i) => entry === prev.workHistory[i]) ? prev : { ...prev, workHistory: sorted };
  });
  // Not on blur while a calendar is open or a pointer just started inside the list (see the hook): the picked date
  // must land on the row it was opened for. Save still sorts.
  const workHistoryLeaveProps = useSortOnSectionLeave(sortWorkHistoryNow);
  // A work-history or training date was edited: store it and drop the inline errors it could have caused.
  // Changing FROM also clears the TO error, because TO is checked against FROM again.
  const updateWorkHistoryDate = (i, key, value) => {
    updateListItem("workHistory", i, key, value);
    clearFieldError(workHistoryToField(i));
    if (key === "dateFrom") clearFieldError(workHistoryFromField(i));
  };
  const updateTrainingDate = (i, key, value) => {
    updateListItem("vocationalTrainings", i, key, value);
    clearFieldError(trainingToField(i));
    if (key === "durationFrom") clearFieldError(trainingFromField(i));
  };

  const addToCappedList = (field, value, cap) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setFormData((prev) => {
      const list = prev[field] || [];
      if (list.length >= cap) return prev;
      if (list.some((v) => v.toLowerCase() === trimmed.toLowerCase())) return prev;
      return { ...prev, [field]: [...list, trimmed] };
    });
  };
  const removeFromCappedList = (field, value) => setFormData((prev) => ({ ...prev, [field]: (prev[field] || []).filter((v) => v !== value) }));

  const addListItem = (field, template) => setFormData((prev) => ({ ...prev, [field]: [...(prev[field] || []), template] }));
  const updateListItem = (field, index, key, value) => setFormData((prev) => {
    const list = [...(prev[field] || [])];
    list[index] = { ...list[index], [key]: value };
    return { ...prev, [field]: list };
  });
  const removeListItem = (field, index) => {
    setFormData((prev) => ({ ...prev, [field]: (prev[field] || []).filter((_, i) => i !== index) }));
    if (ROW_ERROR_PREFIXES[field]) {
      // Rating, name and date errors are keyed by row number: drop this row's and shift the later ones up.
      const next = {};
      Object.entries(fieldErrors).forEach(([name, entry]) => {
        const prefix = ROW_ERROR_PREFIXES[field].find((p) => name.startsWith(p));
        if (!prefix) { next[name] = entry; return; }
        const row = Number(name.slice(prefix.length));
        if (row < index) next[name] = entry;
        else if (row > index) next[`${prefix}${row - 1}`] = entry;
      });
      replaceErrors(next);
    }
  };

  // Merge profile data from API
  const mergeProfileData = (data) => {
    const userData = data.user || {};
    const profileData = data.profile || {};
    const merged = { ...userData };
    if (userData.role === "employer" && profileData.businessAddress) {
      merged.businessAddressStructured = profileData.businessAddress;
    }
    // profileData is a separate document (JobseekerProfile/EmployerProfile)
    // with its own _id/userId/timestamps — those must never overwrite the
    // User document's own identity fields. Otherwise the merged object's
    // `_id` gets replaced with the profile sub-document's id, which then
    // flows into AuthContext's `user` via login() below, changes the id
    // SocketProvider keys its connection on, and causes the socket to
    // disconnect/reconnect — see AuthContext.jsx's mergeProfileIntoUser,
    // which strips these same fields for the same reason.
    const restProfile = Object.fromEntries(Object.entries(profileData).filter(([key]) => !["businessAddress", "_id", "id", "userId", "createdAt", "updatedAt", "__v"].includes(key)));
    Object.assign(merged, restProfile);
    return merged;
  };

  useEffect(() => {
    // Guards against a hard page-load landing directly on this route: on
    // first paint AuthContext's own user hydration may not have resolved
    // yet, so `currentUserId` starts out null. Re-running once it becomes
    // known (rather than only once on mount) makes sure this fetch — and the
    // draft's per-account localStorage key above — are never left keyed to
    // "no user yet" for the lifetime of the page.
    if (!currentUserId) return;
    const fetchProfile = async () => {
      try {
        const { data } = await authAPI.getProfile();
        const merged = mergeProfileData(data);
        setProfileCompleteness(data.profileCompleteness || null);

        // Always populate form from API on component mount
        // This ensures fresh data from server is displayed, not stale persisted state
        const nextFormData = mapMergedToFormData(merged);
        const nextSkills = Array.isArray(merged.skills) ? merged.skills : [];
        const nextPreferredIndustries = Array.isArray(merged.preferredIndustries) ? merged.preferredIndustries : [];
        const nextIndustryPreferenceLevel = merged.industryPreferenceLevel || "flexible";

        setFormData(nextFormData);
        setSkills(nextSkills);
        setPreferredIndustries(nextPreferredIndustries);
        setIndustryPreferenceLevel(nextIndustryPreferenceLevel);
        setNsrpConsentAt(merged.nsrpConsentAt || "");
        setSavedBaseline({
          formData: nextFormData,
          skills: nextSkills,
          preferredIndustries: nextPreferredIndustries,
          industryPreferenceLevel: nextIndustryPreferenceLevel,
        });

        setExistingResume(merged.resumeFile || "");
        setExistingBusinessPermit(merged.businessPermitUrl || "");
        setExistingRegistrationDoc(merged.registrationDocUrl || "");

        login(getToken(), merged);
      } catch {
        // Fallback to user context if API fails
        if (user) {
          const fallbackFormData = {
            ...initialFormData,
            name: user.name || "",
            surname: user.surname || "",
            firstName: user.firstName || "",
            middleName: user.middleName || "",
            suffix: user.suffix || "",
            email: user.email || "",
            phone: user.phone || "",
            address: user.address || "",
            businessAddress: user.businessAddress || user.address || "",
            companyName: user.companyName || "",
            industry: user.industry || "",
            companySize: user.companySize || "",
            website: user.website || "",
            companyDescription: user.companyDescription || "",
            desiredJobTitle: user.desiredJobTitle || "",
            workExperience: user.workExperience || "",
            educationalAttainment: user.educationalAttainment || "",
            availabilityStatus: user.availabilityStatus || "",
          };
          const fallbackSkills = Array.isArray(user.skills) ? user.skills : [];
          setFormData(fallbackFormData);
          setSkills(fallbackSkills);
          setSavedBaseline({
            formData: fallbackFormData,
            skills: fallbackSkills,
            preferredIndustries,
            industryPreferenceLevel,
          });
        }
      }
    };

    fetchProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId]);

  const handleChange = (event) => {
    setFormData((prev) => ({ ...prev, [event.target.name]: event.target.value }));
    clearFieldError(event.target.name);
  };

  // Phone controls report a ready value (E.164, or partial text while typing).
  const handlePhoneChange = (name) => (value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
    clearFieldError(name);
  };

  const handleTextAreaChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const [industryModalOpen, setIndustryModalOpen] = useState(false);
  const [skillsModalOpen, setSkillsModalOpen] = useState(false);

  const handleNestedChange = (parent, field, value) => {
    setFormData((prev) => ({
      ...prev,
      [parent]: { ...prev[parent], [field]: value },
    }));
  };

  const toggleIndustry = (industry) => {
    setPreferredIndustries(prev =>
      prev.includes(industry)
        ? prev.filter(i => i !== industry)
        : [...prev, industry]
    );
  };

  const addSkill = (value) => {
    // Stored under the shared catalog's wording ("team work" -> "Teamwork"); anything else stays as typed (a custom skill).
    const trimmed = canonicalSkillLabel(value.trim(), { categories: ["personal"] });
    if (!trimmed) return;
    if (skills.some((skill) => sameSkill(skill, trimmed))) return;
    setSkills((prev) => [...prev, trimmed]);
  };

  const handleRemoveSkill = (skillToRemove) => {
    setSkills((prev) => prev.filter((skill) => skill !== skillToRemove));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    // Check the fields first: a problem is shown on the field (and its tab is
    // opened) instead of after the confirmation and a failed save.
    let savedSecondary = "";
    let savedForm = null;
    try {
      savedForm = JSON.parse(baselineRef.current || "null")?.formData || null;
      savedSecondary = savedForm?.mobileSecondary || "";
    } catch {
      savedSecondary = "";
    }
    const found = getProfileFormErrors(formData, {
      role: user?.role,
      originalPhone: user?.phone,
      originalSecondary: savedSecondary,
      original: savedForm,
    });
    replaceErrors(found);
    const problemCount = Object.keys(found).length;
    if (problemCount > 0) {
      const tab = firstErrorTab(found);
      if (tab) setActiveTab(tab);
      setError(t("formErrors.needsAttention", { count: problemCount }));
      window.setTimeout(() => window.requestAnimationFrame(() => focusFirstInvalid(PROFILE_FIELD_ORDER, found)), 0);
      return;
    }
    const streetFields = [formData.presentAddress?.street, formData.permanentAddress?.street, formData.businessAddressStructured?.street];
    if (streetFields.some((v) => addressTextInvalid(v, placeIndex))) {
      setError(t("places.addressInvalid"));
      return;
    }
    const proceed = await confirm({
      title: "Save changes?",
      message: "This will update your profile with the changes you've made.",
      confirmLabel: "Save Profile",
      cancelLabel: "Cancel",
    });
    if (!proceed) return;
    await performSave();
  };

  const performSave = async () => {
    setLoading(true);
    setError("");
    setEmailChangeNotice("");

    const previousEmail = (user?.email || "").trim().toLowerCase();

    try {
      const data = new FormData();
      const composedName = [formData.firstName, formData.middleName, formData.surname, formData.suffix].filter(Boolean).join(" ");
      // For an employer, `name` is the business's display identity — mirror
      // whatever is in Company Name rather than a separately-typed value (the
      // server does this same sync independently; see authController.updateProfile).
      data.append("name", isEmployer ? formData.companyName : (!isAdmin && composedName) ? composedName : formData.name);
      // An email-less (username-only) account has none to send; email is read-only here anyway.
      if (formData.email) data.append("email", formData.email);
      data.append("phone", formData.phone);

      if (isAdmin) {
        if (currentPassword || newPassword || confirmPassword) {
          if (!currentPassword || !newPassword) {
            throw new Error("Current password and new password are required");
          }
          if (newPassword !== confirmPassword) {
            throw new Error("New password and confirm password do not match");
          }
          data.append("currentPassword", currentPassword);
          data.append("newPassword", newPassword);
        }
      } else if (isEmployer) {
        data.append("dateOfBirth", formData.dateOfBirth);
        data.append("gender", formData.gender);
        data.append("companyName", formData.companyName);
        data.append("industry", formData.industry);
        data.append("companySize", formData.companySize);
        data.append("website", formData.website);
        data.append("companyDescription", formData.companyDescription);
        data.append("businessAddress", formData.businessAddress);
        data.append("tradeName", formData.tradeName);
        data.append("acronym", formData.acronym);
        data.append("tin", formData.tin);
        data.append("officeType", formData.officeType);
        data.append(
          "employerClassification",
          JSON.stringify({
            type: formData.employerClassificationType,
            subtype: formData.employerClassificationSubtype,
          })
        );
        data.append("totalWorkforceSize", formData.totalWorkforceSize);
        data.append("ownerName", formData.ownerName);
        data.append("contactPersonName", formData.contactPersonName);
        data.append("contactPersonPosition", formData.contactPersonPosition);
        data.append("fax", formData.fax);
        data.append("businessAddressStructured", JSON.stringify(formData.businessAddressStructured));
        if (businessPermitFile) data.append("businessPermit", businessPermitFile);
        if (registrationDocFile) data.append("registrationDoc", registrationDocFile);
      } else {
        data.append("surname", formData.surname);
        data.append("firstName", formData.firstName);
        data.append("middleName", formData.middleName);
        data.append("suffix", formData.suffix);
        data.append("dateOfBirth", formData.dateOfBirth);
        data.append("gender", formData.gender);
        data.append("about", formData.about);
        data.append("address", formData.address);
        data.append("preferredOccupations", JSON.stringify(formData.preferredOccupations));
        data.append("desiredJobTitle", formData.preferredOccupations[0] || formData.desiredJobTitle);
        data.append("preferredWorkLocationLocal", JSON.stringify(formData.preferredWorkLocationLocal));
        data.append("preferredWorkLocationOverseas", JSON.stringify(formData.preferredWorkLocationOverseas));
        data.append("expectedSalaryMin", formData.expectedSalaryMin);
        data.append("expectedSalaryMax", formData.expectedSalaryMax);
        data.append("workExperience", formData.workExperience);
        data.append("educationalAttainment", formData.educationalAttainment);
        data.append("schoolAttended", formData.schoolAttended);
        data.append("schoolAttendedOther", formData.schoolAttendedOther);
        data.append("course", formData.course);
        data.append("yearGraduated", formData.yearGraduated);
        data.append("languageProficiency", JSON.stringify(formData.languageProficiency));
        // otherLanguages goes with the Rev 3 fields (buildRev3Payload); the server keeps languageOthersLabel in step.
        data.append("workHistory", JSON.stringify(sortWorkHistory(formData.workHistory)));
        data.append("vocationalTrainings", JSON.stringify(formData.vocationalTrainings));
        data.append("eligibilities", JSON.stringify(formData.eligibilities));
        data.append("professionalLicenses", JSON.stringify(formData.professionalLicenses));
        data.append("availabilityStatus", formData.availabilityStatus);
        data.append("skills", JSON.stringify(skills));
        data.append("preferredIndustries", JSON.stringify(preferredIndustries));
        data.append("industryPreferenceLevel", industryPreferenceLevel);
        data.append("preferredJobTypes", JSON.stringify(formData.preferredJobTypes));
        data.append("preferredWorkNature", JSON.stringify(formData.preferredWorkNature));
        data.append("civilStatus", formData.civilStatus);
        data.append("civilStatusOther", formData.civilStatusOther);
        data.append("placeOfBirth", formData.placeOfBirth);
        data.append("citizenship", formData.citizenship);
        data.append("height", formData.height || "");
        data.append("heightUnit", formData.heightUnit || "cm");
        data.append("weight", formData.weight || "");
        data.append("weightUnit", formData.weightUnit || "kg");
        data.append("religion", formData.religion);
        data.append("tin", formData.tin);
        data.append("sssGsisNo", formData.sssGsisNo);
        data.append("pagibigNo", formData.pagibigNo);
        data.append("philhealthNo", formData.philhealthNo);
        data.append("landline", formData.landline);
        data.append("mobileSecondary", formData.mobileSecondary);
        data.append("presentAddress", JSON.stringify(formData.presentAddress));
        data.append("permanentAddress", JSON.stringify(formData.permanentAddress));
        data.append("disability", JSON.stringify(formData.disability));
        data.append("is4psBeneficiary", formData.is4psBeneficiary ? "true" : "false");
        data.append("_4psHouseholdId", formData._4psHouseholdId);
        data.append("isOfw", formData.isOfw ? "true" : "false");
        data.append("isRepatriated", formData.isRepatriated ? "true" : "false");
        data.append("repatriationIntent", formData.repatriationIntent);
        data.append("passportNo", formData.passportNo);
        data.append("passportExpiryDate", formData.passportExpiryDate);
        data.append("employmentStatus", formData.employmentStatus);
        data.append("employmentType", formData.employmentType);
        data.append("unemploymentReason", formData.unemploymentReason);
        data.append("laidoffCountry", formData.laidoffCountry);
        // NSRP Form 1 Rev 3 fields, encoded exactly as onboarding sends them (this also
        // carries disabilityOther). The occupation rows go with the save only when the person
        // changed them: the server rewrites preferredOccupations from the rows, so sending the
        // rows seeded from an older list would drop a fourth occupation. [] is sent only when
        // the person had rows and removed them all (the server clears preferredOccupations on []).
        let savedRows = null;
        try {
          const rows = JSON.parse(baselineRef.current || "null")?.formData?.jobPreferences;
          savedRows = Array.isArray(rows) ? rows : null;
        } catch {
          savedRows = null;
        }
        const rowsUnchanged = savedRows !== null && JSON.stringify(savedRows) === JSON.stringify(formData.jobPreferences);
        const rev3Payload = buildRev3Payload({ ...formData, nsrpConsent }, { clearJobPreferences: Boolean(savedRows?.length) });
        if (rowsUnchanged) delete rev3Payload.jobPreferences;
        Object.entries(rev3Payload).forEach(([key, value]) => data.append(key, value));
        if (resumeFile) data.append("resumeFile", resumeFile);
      }

      if (!resumeFile && documentClearFlags.resume && existingResume) data.append("resumeFile", "");
      if (!businessPermitFile && documentClearFlags.businessPermit && existingBusinessPermit) data.append("businessPermit", "");
      if (!registrationDocFile && documentClearFlags.registrationDoc && existingRegistrationDoc) data.append("registrationDoc", "");

      const { data: response } = await authAPI.updateProfile(data);
      // A staff password change revokes every earlier token, including this
      // one; the server sends a fresh token so this session stays signed in.
      if (response?.token) {
        storeToken(response.token);
        setToken(response.token);
      }
      toast.success(response.message || "Profile updated successfully");

      // A resume uploaded here only sets the single NSRP Form 1 slot on the
      // user document — it's invisible to the actual job-application flow,
      // which sources its resume choices from the document library. Mirror
      // it there too so a resume saved from any entry point is usable both
      // for NSRP and for applying to jobs.
      if (resumeFile && !isEmployer && !isAdmin) {
        try {
          await jobseekerDocumentAPI.upload({
            file: resumeFile,
            kind: "resume",
            title: resumeFile.name,
            source: "upload",
          });
        } catch (libraryError) {
          // The profile save already succeeded — don't let a library-mirror
          // failure surface as if the whole action failed.
          console.warn("Failed to mirror resume into the document library", libraryError);
        }
      }

      const newEmail = (response.user?.email || formData.email || "").trim();
      if (previousEmail && newEmail && newEmail.toLowerCase() !== previousEmail) {
        setEmailChangeNotice(newEmail);
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setDocumentClearFlags({ resume: false, validId: false, businessPermit: false, registrationDoc: false });
      login(getToken(), response.user);
      setProfileCompleteness(response.profileCompleteness || null);

      // Update form with fresh server response to keep fields populated
      const merged = mergeProfileData(response);
      const savedFormData = mapMergedToFormData(merged);
      const savedSkills = Array.isArray(merged.skills) ? merged.skills : [];
      const savedPreferredIndustries = Array.isArray(merged.preferredIndustries) ? merged.preferredIndustries : [];
      const savedIndustryPreferenceLevel = merged.industryPreferenceLevel || "flexible";

      setFormData(savedFormData);
      setSkills(savedSkills);
      setPreferredIndustries(savedPreferredIndustries);
      setIndustryPreferenceLevel(savedIndustryPreferenceLevel);
      setNsrpConsentAt(merged.nsrpConsentAt || "");
      setNsrpConsent(false);
      setSavedBaseline({
        formData: savedFormData,
        skills: savedSkills,
        preferredIndustries: savedPreferredIndustries,
        industryPreferenceLevel: savedIndustryPreferenceLevel,
      });
    } catch (err) {
      const message = err.response?.data?.message || err.message || "Failed to update profile";
      // A field-level answer ({ code, field }) also marks the field and opens its tab.
      const mapped = mapServerError(err);
      // The server names the language test text "languageCertifications.othersLabel" (and its date
      // "languageCertifications.validityDate"); the form's fields are languageOthersLabel / languageCertifications.
      const field = { "languageCertifications.othersLabel": "languageOthersLabel", "languageCertifications.validityDate": "languageCertifications" }[mapped.field] || mapped.field;
      if (field && PROFILE_FIELD_TABS[field]) {
        const entry = { key: mapped.key, params: mapped.params, message: mapped.message };
        replaceErrors({ [field]: entry });
        setActiveTab(PROFILE_FIELD_TABS[field]);
        window.setTimeout(() => window.requestAnimationFrame(() => focusFirstInvalid(PROFILE_FIELD_ORDER, { [field]: entry })), 0);
      }
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };


  const handleSubmitVerification = async () => {
    setVerifySubmitting(true);
    setVerifyMsg("");
    try {
      const { data } = await verificationAPI.submit();
      const successMessage = data?.message || "Submitted for review.";
      setVerifyMsg(successMessage);
      toast.success(successMessage);
      // Re-hydrate so the new "pending" status shows immediately.
      await login(getToken(), { ...user, verificationStatus: "pending" });
    } catch (err) {
      const message = err.response?.data?.message || "Failed to submit for review.";
      setVerifyMsg(message);
      toast.error(message);
    } finally {
      setVerifySubmitting(false);
    }
  };

  const tabs = [
    { id: "profile", label: isEmployer ? "Company Info" : "Personal Info", icon: isEmployer ? <FaBuilding /> : <FaUser /> },
    ...(!isAdmin && !isEmployer ? [
      { id: "career", label: "Career", icon: <FaBriefcase /> },
      { id: "training", label: "Training & Eligibility", icon: <FaUserGraduate /> },
    ] : []),
    ...(!isAdmin ? [{ id: "nsrp", label: "NSRP Details", icon: isEmployer ? <FaBuilding /> : <FaIdCard /> }] : []),
    ...(!isAdmin ? [{ id: "documents", label: "Documents", icon: <FaFileAlt /> }] : []),
  ];

  const isTabComplete = (tabId) => {
    switch (tabId) {
      case "profile":
        if (isAdmin) return Boolean(formData.name && formData.email);
        if (isEmployer) return Boolean(formData.name && formData.email && formData.companyName && formData.businessAddress);
        return Boolean(formData.surname && formData.firstName && formData.dateOfBirth && formData.address);
      case "career":
        return formData.preferredOccupations.length > 0 && Boolean(formData.workExperience) && Boolean(formData.educationalAttainment);
      case "training":
        return formData.vocationalTrainings.length > 0 || formData.eligibilities.length > 0 || formData.professionalLicenses.length > 0;
      case "nsrp":
        if (isEmployer) return Boolean(formData.tradeName && formData.tin && formData.officeType);
        return Boolean(formData.civilStatus && formData.citizenship && formData.presentAddress.municipality);
      case "documents":
        if (isEmployer) return Boolean(businessPermitFile || existingBusinessPermit) && Boolean(registrationDocFile || existingRegistrationDoc);
        return Boolean(resumeFile || existingResume) && Boolean(govIdExisting?.hasFront);
      default:
        return false;
    }
  };

  // Sections still to do (jobseeker header: "Still to do: Career, Documents"),
  // each a link that opens that section. Uses the same per-section check as the rail.
  const missingTabs = !isAdmin && !isEmployer ? tabs.filter((tab) => !isTabComplete(tab.id)) : [];
  const activeTabMeta = tabs.find((tab) => tab.id === activeTab) || tabs[0];
  const sectionHelpKey = activeTabMeta?.id === "profile" && isEmployer ? "employerProfile" : activeTabMeta?.id;

  // Dirty = current form state differs from the last state actually saved to
  // the server (not from the localStorage draft, which tracks every keystroke
  // regardless of whether it was ever submitted).
  const isDirty =
    baselineRef.current !== null &&
    (baselineRef.current !== JSON.stringify({ formData, skills, preferredIndustries, industryPreferenceLevel }) ||
      Boolean(currentPassword || newPassword || confirmPassword));

  // Covers an actual browser-level departure (refresh, close tab, typed URL,
  // browser back/forward) — the browser shows its own built-in confirmation
  // here; no site can supply custom text for this particular dialog.
  useEffect(() => {
    const handleBeforeUnload = (event) => {
      if (!isDirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Covers in-app navigation away from this page (the Back link and the
  // Resume Studio link) with our own styled confirm dialog.
  const guardNavigation = async (event, to) => {
    if (!isDirty) return;
    event.preventDefault();
    const leave = await confirm({
      title: "Leave without saving?",
      message: "You have unsaved changes to your profile. If you leave now, those changes will be lost.",
      confirmLabel: "Discard changes",
      cancelLabel: "Keep editing",
      tone: "danger",
    });
    if (leave) navigate(to);
  };

  // Reset the form to the last state saved on the server (the same snapshot the
  // dirty check compares against) and clear any typed passwords.
  const handleDiscard = async () => {
    if (!isDirty || baselineRef.current === null) return;
    const ok = await confirm({
      title: t("profileEditor.discardTitle"),
      message: t("profileEditor.discardMessage"),
      confirmLabel: t("profileEditor.discardConfirm"),
      cancelLabel: t("profileEditor.keepEditing"),
      tone: "danger",
    });
    if (!ok) return;
    try {
      const base = JSON.parse(baselineRef.current);
      setPersistedState((prev) => ({
        ...prev,
        formData: base.formData,
        skills: base.skills,
        preferredIndustries: base.preferredIndustries,
        industryPreferenceLevel: base.industryPreferenceLevel,
      }));
    } catch {
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setNsrpConsent(false);
    setError("");
  };

  return (
    <div className="editprofile-shell ep-page">
      <aside className="editprofile-rail">
        <div className="editprofile-rail-topbar">
          <Link to="/profile" className="editprofile-rail-back" onClick={(event) => guardNavigation(event, "/profile")}>
            <FaArrowLeft />
            <span className="editprofile-rail-back-label"> Back to Profile</span>
          </Link>
          <ul className="editprofile-tabs" aria-label={t("profileEditor.sectionsNav")}>
          {tabs.map((tab) => (
            <li key={tab.id}>
              <button type="button" className={`editprofile-tab ${activeTab === tab.id ? "active" : ""}`} aria-label={`${tab.label}, ${isTabComplete(tab.id) ? t("profileEditor.statusComplete") : t("profileEditor.statusTodo")}`} aria-current={activeTab === tab.id ? "true" : undefined} onClick={() => setActiveTab(tab.id)}>
                {tab.icon}
                <span className="editprofile-tab-label">{tab.label}</span>
                <span className={`editprofile-tab-dot ${isTabComplete(tab.id) ? "editprofile-tab-dot--done" : ""}`} aria-hidden="true" />
                <span className="editprofile-tab-status">
                  {isTabComplete(tab.id) ? t("profileEditor.statusComplete") : t("profileEditor.statusTodo")}
                </span>
              </button>
            </li>
          ))}
          </ul>
        </div>
        {!isAdmin && !isEmployer ? (
          <Link
            to="/profile/resume"
            className="editprofile-rail-resume"
            onClick={(event) => guardNavigation(event, "/profile/resume")}
          >
            <FaMagic /> Resume &amp; Cover Letter Studio
          </Link>
        ) : null}
      </aside>

      <div className="editprofile-panel" ref={panelRef}>
        {/* Own <form> inside, so it stays outside the profile form (no nested forms).
            Shown on the first section only, where the sign-in email belongs. */}
        {activeTab === "profile" ? <EmailChangeCard currentEmail={user?.email || formData.email} /> : null}

        <form className="editprofile-panel-inner" id="edit-profile-form" onSubmit={handleSubmit}>
          <div className="editprofile-panel-header ep-header">
            <div className="ep-header__text">
              <h1 className="editprofile-panel-title">Edit Profile</h1>
              <p className="editprofile-panel-subtitle">Update your personal information and preferences</p>
              {missingTabs.length > 0 && (
                <p className="ep-missing">
                  <span>{t("profileEditor.stillToDo")}</span>
                  {missingTabs.map((tab) => (
                    <button key={tab.id} type="button" className="ep-missing__link" onClick={() => setActiveTab(tab.id)}>
                      {tab.label}
                    </button>
                  ))}
                </p>
              )}
            </div>
            {!isAdmin && !isEmployer && profileCompleteness && (
              <div
                className="ep-ring"
                role="img"
                aria-label={t("profileEditor.ringLabel", { percent: profileCompleteness.percent })}
                style={{ "--ep-pct": Math.min(100, Math.max(0, profileCompleteness.percent)) }}
              >
                <span className="ep-ring__value" aria-hidden="true">{profileCompleteness.percent}%</span>
                <span className="ep-ring__sub" aria-hidden="true">
                  {profileCompleteness.filled} of {profileCompleteness.total}
                </span>
              </div>
            )}
          </div>

          {error && <div className="alert alert-error" role="alert">{error}</div>}
          {emailChangeNotice && (
            <div className="alert alert-warning">
              Your sign-in email is now <strong>{emailChangeNotice}</strong>. If your browser or
              password manager saved your old email, update it there too — otherwise the old
              address may be auto-filled and your next login will fail.
            </div>
          )}

          <div className="editprofile-card ds-card">
          {activeTabMeta && (
            <div className="ep-section-head">
              <span className="ep-section-head__icon" aria-hidden="true">{activeTabMeta.icon}</span>
              <div className="ep-section-head__text">
                <h2 className="ep-section-head__title">{activeTabMeta.label}</h2>
                <p className="ep-section-head__help">{t(`profileEditor.help.${sectionHelpKey}`, { defaultValue: "" })}</p>
              </div>
              {!isAdmin && !isEmployer && (
                <span className={`ep-chip ${isTabComplete(activeTabMeta.id) ? "ep-chip--done" : ""}`}>
                  {isTabComplete(activeTabMeta.id) ? t("profileEditor.statusComplete") : t("profileEditor.statusTodo")}
                </span>
              )}
            </div>
          )}
          <div className="profile-fields">
          {/* --- PERSONAL INFO TAB --- */}
          {activeTab === "profile" && (
            <>
              <div className="profile-field-group">
                {isAdmin ? (
                  <div className="profile-field">
                    <label htmlFor="name"><FaUser /> Full Name</label>
                    <input id="name" type="text" name="name" value={formData.name} onChange={handleChange} required />
                  </div>
                ) : isEmployer ? null : (
                  <>
                    <div className="profile-field-grid">
                      <div className="profile-field">
                        <label htmlFor="surname"><FaUser /> Surname</label>
                        <input id="surname" type="text" name="surname" value={formData.surname} onChange={handleChange} required />
                      </div>
                      <div className="profile-field">
                        <label htmlFor="firstName">First Name</label>
                        <input id="firstName" type="text" name="firstName" value={formData.firstName} onChange={handleChange} required />
                      </div>
                    </div>
                    <div className="profile-field-grid">
                      <div className="profile-field">
                        <label htmlFor="middleName">Middle Name</label>
                        <input id="middleName" type="text" name="middleName" value={formData.middleName} onChange={handleChange} />
                      </div>
                      <div className="profile-field">
                        <label htmlFor="suffix">Suffix</label>
                        <input id="suffix" type="text" name="suffix" placeholder="Jr., III, etc." value={formData.suffix} onChange={handleChange} />
                      </div>
                    </div>
                  </>
                )}
                <div className="profile-field">
                  <PhoneInput
                    id="phone"
                    name="phone"
                    label={<><FaPhone aria-hidden="true" /> Phone</>}
                    value={formData.phone}
                    onChange={handlePhoneChange("phone")}
                    error={fieldErrors.phone}
                    allowLandline={isEmployer || isAdmin}
                  />
                </div>
              </div>

              {isAdmin ? (
                <div className="profile-field-group profile-password-group">
                  <h3 className="profile-section-title">🔒 Change Password</h3>
                  <div className="profile-field">
                    <label htmlFor="currentPassword">Current Password</label>
                    <PasswordField wrapperClassName="password-input-wrapper" toggleClassName="password-toggle-btn" id="currentPassword" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Enter current password" autoComplete="current-password" />
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label htmlFor="newPassword">New Password</label>
                      <PasswordField wrapperClassName="password-input-wrapper" toggleClassName="password-toggle-btn" id="newPassword" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" />
                    </div>
                    <div className="profile-field">
                      <label htmlFor="confirmPassword">Confirm Password</label>
                      <PasswordField wrapperClassName="password-input-wrapper" toggleClassName="password-toggle-btn" id="confirmPassword" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter new password" autoComplete="new-password" />
                    </div>
                  </div>
                </div>
              ) : isEmployer ? null : (
                <>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      {/* Locked once set: only PESO staff can change it, with proof of age. */}
                      <DateField
                        id="dateOfBirth"
                        name="dateOfBirth"
                        label={<><FaCalendarAlt /> Date of Birth</>}
                        value={formData.dateOfBirth}
                        onChange={(v) => { setFormData((prev) => ({ ...prev, dateOfBirth: v })); clearFieldError("dateOfBirth"); }}
                        max={todayIso()}
                        maxMessage={t("wizardErrors.dateOfBirthFuture")}
                        error={fieldErrors.dateOfBirth}
                        readOnly={dobLocked}
                        helperText={dobLocked ? t("ageGate.dobLockedProfile") : undefined}
                      />
                    </div>
                    <div className="profile-field">
                      <label htmlFor="gender">Gender</label>
                      <select id="gender" name="gender" value={formData.gender} onChange={handleChange}>
                        <option value="">Select</option>
                        {GENDER_OPTIONS.map((g) => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="profile-field">
                    <label><FaMapMarkerAlt /> Address</label>
                    <LocationSelect
                      value={formData.address}
                      onChange={(loc) => setFormData((prev) => ({ ...prev, address: loc }))}
                      disabled={loading}
                      required
                    />
                  </div>
                  <TextAreaField
                    id="about"
                    label="About You"
                    value={formData.about}
                    onChange={handleTextAreaChange}
                    placeholder="Tell employers about yourself..."
                  />
                  <div className="profile-field-group">
                    <h3 className="profile-section-title">Preferred Industries</h3>
                    <p className="profile-section-hint">Select the industries you are interested in working in.</p>

                    <div className="industry-pills-desktop">
                      <IndustryPillsGrid
                        options={INDUSTRY_OPTIONS}
                        selected={preferredIndustries}
                        onToggle={toggleIndustry}
                        disabled={loading}
                      />
                    </div>

                    <div className="industry-mobile-summary">
                      <div className="industry-chip-list">
                        {preferredIndustries.length === 0 ? (
                          <span className="industry-chip-empty">No industries selected yet</span>
                        ) : (
                          preferredIndustries.map((ind) => (
                            <span key={ind} className="industry-chip">
                              {ind}
                              <button type="button" onClick={() => toggleIndustry(ind)} aria-label={`Remove ${ind}`}>
                                <FaTimes />
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                      <button
                        type="button"
                        className="industry-select-trigger"
                        onClick={() => setIndustryModalOpen(true)}
                        disabled={loading}
                      >
                        <FaPlus /> Select Industries
                      </button>
                    </div>

                    {industryModalOpen ? (
                      <div className="industry-modal-overlay" onClick={() => setIndustryModalOpen(false)}>
                        <div
                          className="industry-modal"
                          role="dialog"
                          aria-modal="true"
                          aria-label="Select preferred industries"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className="industry-modal-head">
                            <h4>Select Industries</h4>
                            <button
                              type="button"
                              className="industry-modal-close"
                              onClick={() => setIndustryModalOpen(false)}
                              aria-label="Close"
                            >
                              <FaTimes />
                            </button>
                          </div>
                          <div className="industry-modal-body">
                            <IndustryPillsGrid
                              options={INDUSTRY_OPTIONS}
                              selected={preferredIndustries}
                              onToggle={toggleIndustry}
                              disabled={loading}
                            />
                          </div>
                          <div className="industry-modal-foot">
                            <button type="button" className="industry-modal-done" onClick={() => setIndustryModalOpen(false)}>
                              Done ({preferredIndustries.length} selected)
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div style={{ marginTop: '1.5rem' }}>
                      <span className="profile-label">Preference Mode</span>
                      <div className="pill-row">
                        <button
                          type="button"
                          className={`pill-btn ${industryPreferenceLevel === "flexible" ? "active" : ""}`}
                          onClick={() => setIndustryPreferenceLevel("flexible")}
                          disabled={loading}
                        >
                          Flexible (Show all jobs, prioritize these)
                        </button>
                        <button
                          type="button"
                          className={`pill-btn ${industryPreferenceLevel === "strict" ? "active" : ""}`}
                          onClick={() => setIndustryPreferenceLevel("strict")}
                          disabled={loading}
                        >
                          Strict (Only show these industries)
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="profile-field-group">
                    <h3 className="profile-section-title">Preferred Work Arrangement</h3>
                    <p className="profile-section-hint">
                      Used to match you with jobs that fit how you want to work. Optional — leave blank if you're open to anything.
                    </p>

                    <PreferencePills
                      className="profile-field"
                      legendClassName="profile-label"
                      legend={t("jobPrefs.jobType")}
                      options={JOB_TYPES}
                      selected={formData.preferredJobTypes}
                      onToggle={toggleJobType}
                      labelFor={(jt) => JOB_TYPE_LABELS[jt] || jt}
                      disabled={loading}
                    />

                    <PreferencePills
                      className="profile-field"
                      legendClassName="profile-label"
                      legend={t("jobPrefs.workSetup")}
                      options={WORK_NATURE_OPTIONS}
                      selected={formData.preferredWorkNature}
                      onToggle={toggleWorkNature}
                      labelFor={(wn) => t(`jobPrefs.workNature.${wn}`)}
                      disabled={loading}
                    />
                  </div>
                </>
              )}

              {isEmployer && (
                <div className="profile-field-group">
                  <h3 className="profile-section-title"><FaBuilding /> Company Profile</h3>
                  <div className="profile-field">
                    <label htmlFor="companyName">Company Name</label>
                    <input id="companyName" type="text" name="companyName" value={formData.companyName} onChange={handleChange} />
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label htmlFor="industry">Industry / Sector</label>
                      <select id="industry" name="industry" value={formData.industry} onChange={handleChange}>
                        <option value="">Select Industry</option>
                        {INDUSTRY_OPTIONS.map(ind => (
                          <option key={ind} value={ind}>{ind}</option>
                        ))}
                      </select>
                    </div>
                    <div className="profile-field">
                      <label htmlFor="companySize">Company Size</label>
                      <select id="companySize" name="companySize" value={formData.companySize} onChange={handleChange}>
                        <option value="">Select Size</option>
                        {WORKFORCE_SIZE_OPTIONS.map(({ value, label }) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="profile-field">
                    <label htmlFor="website">Website / Facebook Page</label>
                    <input id="website" type="url" name="website" value={formData.website} onChange={handleChange} placeholder="https://..." />
                  </div>
                  <div className="profile-field">
                    <label><FaMapMarkerAlt /> Business Address</label>
                    <LocationSelect
                      value={formData.businessAddress}
                      onChange={(loc) => setFormData((prev) => ({ ...prev, businessAddress: loc }))}
                      disabled={loading}
                      required
                    />
                    <p className="help-text" style={{ marginTop: "6px" }}>
                      Shown on your job postings and public profile. The detailed, form-ready version
                      (street, barangay, etc.) is set separately under the <strong>NSRP Details</strong> tab.
                    </p>
                  </div>
                  <TextAreaField
                    id="companyDescription"
                    label="Company Description"
                    value={formData.companyDescription}
                    onChange={handleTextAreaChange}
                  />
                </div>
              )}
            </>
          )}

          {/* --- CAREER TAB (jobseeker only) --- */}
          {activeTab === "career" && !isAdmin && !isEmployer && (
            <div className="profile-field-group">
              <h3 className="profile-section-title"><FaBriefcase /> Preferred Occupations</h3>
              <div className="profile-field">
                <JobPreferenceRows
                  value={formData.jobPreferences}
                  onChange={updateJobPreferences}
                  errors={fieldErrors}
                  t={t}
                  occupationOptions={PH_JOB_TITLES}
                />
              </div>

              <h3 className="profile-section-title">Preferred Work Location</h3>
              <div className="location-cards">
                <div className="location-card">
                  <div className="location-card-title">
                    <span>Local (cities / municipalities)</span>
                    <span className="chip-counter-label">{formData.preferredWorkLocationLocal.length}/3</span>
                  </div>
                  <div className="chip-progress-bar" style={{ marginBottom: "10px" }}><div className="chip-progress-fill" style={{ width: `${(formData.preferredWorkLocationLocal.length / 3) * 100}%` }} /></div>
                  <PlaceCombobox
                    kind="local"
                    values={formData.preferredWorkLocationLocal}
                    atCap={formData.preferredWorkLocationLocal.length >= 3}
                    placeholder={formData.preferredWorkLocationLocal.length >= 3 ? "Maximum of 3 reached" : "e.g. Boac, Marinduque"}
                    disabled={formData.preferredWorkLocationLocal.length >= 3}
                    rowClassName="skills-input-row"
                    addClassName="skill-add-btn"
                    addLabel="Add local work location"
                    onPick={(v) => addToCappedList("preferredWorkLocationLocal", v, 3)}
                  />
                  <div className="skills-tags-wrap">
                    {formData.preferredWorkLocationLocal.map((loc) => (
                      <span key={loc} className="skill-tag">{loc}
                        <button type="button" onClick={() => removeFromCappedList("preferredWorkLocationLocal", loc)} aria-label={`Remove ${loc}`} className="skill-tag-remove"><FaTimes /></button>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="location-card">
                  <div className="location-card-title">
                    <span>Overseas (countries)</span>
                    <span className="chip-counter-label">{formData.preferredWorkLocationOverseas.length}/3</span>
                  </div>
                  <div className="chip-progress-bar" style={{ marginBottom: "10px" }}><div className="chip-progress-fill" style={{ width: `${(formData.preferredWorkLocationOverseas.length / 3) * 100}%` }} /></div>
                  <PlaceCombobox
                    kind="overseas"
                    values={formData.preferredWorkLocationOverseas}
                    atCap={formData.preferredWorkLocationOverseas.length >= 3}
                    placeholder={formData.preferredWorkLocationOverseas.length >= 3 ? "Maximum of 3 reached" : "e.g. Japan"}
                    disabled={formData.preferredWorkLocationOverseas.length >= 3}
                    rowClassName="skills-input-row"
                    addClassName="skill-add-btn"
                    addLabel="Add overseas work location"
                    onPick={(v) => addToCappedList("preferredWorkLocationOverseas", v, 3)}
                  />
                  <div className="skills-tags-wrap">
                    {formData.preferredWorkLocationOverseas.map((loc) => (
                      <span key={loc} className="skill-tag"><CountryFlag country={loc} />{loc}
                        <button type="button" onClick={() => removeFromCappedList("preferredWorkLocationOverseas", loc)} aria-label={`Remove ${loc}`} className="skill-tag-remove"><FaTimes /></button>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="profile-field-grid">
                <div className="profile-field">
                  <label htmlFor="expectedSalaryMin">Expected Salary Min (₱)</label>
                  <input id="expectedSalaryMin" type="number" min="0" name="expectedSalaryMin" value={formData.expectedSalaryMin} onChange={handleChange} />
                </div>
                <div className="profile-field">
                  <label htmlFor="expectedSalaryMax">Expected Salary Max (₱)</label>
                  <input id="expectedSalaryMax" type="number" min="0" name="expectedSalaryMax" value={formData.expectedSalaryMax} onChange={handleChange} />
                </div>
              </div>

              <div className="profile-field">
                <label htmlFor="skills"><FaPlus /> Skills</label>
                <div className="skills-input-row">
                  <input
                    id="skills"
                    type="text"
                    value={skillInput}
                    placeholder="Type a skill and press Enter"
                    onChange={(e) => setSkillInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(skillInput); setSkillInput(""); } }}
                  />
                  <button type="button" className="skill-add-btn" aria-label="Add skill" onClick={() => { addSkill(skillInput); setSkillInput(""); }}><FaPlus /></button>
                </div>
                <div className="skills-tags-wrap">
                  {skills.map((skill) => (
                    <span key={skill} className="skill-tag">
                      {skill}
                      <button type="button" onClick={() => handleRemoveSkill(skill)} aria-label={`Remove ${skill}`} className="skill-tag-remove"><FaTimes /></button>
                    </span>
                  ))}
                </div>
                <div className="skills-suggestions-desktop">
                  <SkillSuggestions
                    industrySuggestions={industrySuggestions}
                    genericSuggestions={genericSuggestions}
                    onAdd={addSkill}
                  />
                </div>

                {industrySuggestions.length > 0 || genericSuggestions.length > 0 ? (
                  <div className="skills-suggestions-mobile">
                    <button
                      type="button"
                      className="industry-select-trigger"
                      onClick={() => setSkillsModalOpen(true)}
                    >
                      <FaPlus /> Browse Suggested Skills
                    </button>
                  </div>
                ) : null}

                {skillsModalOpen ? (
                  <div className="industry-modal-overlay" onClick={() => setSkillsModalOpen(false)}>
                    <div
                      className="industry-modal"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Browse suggested skills"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <div className="industry-modal-head">
                        <h4>Suggested Skills</h4>
                        <button
                          type="button"
                          className="industry-modal-close"
                          onClick={() => setSkillsModalOpen(false)}
                          aria-label="Close"
                        >
                          <FaTimes />
                        </button>
                      </div>
                      <div className="industry-modal-body">
                        <SkillSuggestions
                          industrySuggestions={industrySuggestions}
                          genericSuggestions={genericSuggestions}
                          onAdd={addSkill}
                        />
                      </div>
                      <div className="industry-modal-foot">
                        <button type="button" className="industry-modal-done" onClick={() => setSkillsModalOpen(false)}>
                          Done ({skills.length} selected)
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {skills.length === 0 && industrySuggestions.length === 0 && genericSuggestions.length === 0 && (
                  <p className="help-text" style={{ marginTop: "8px" }}>Add skills to improve job matching and recommendations</p>
                )}
              </div>

              <div className="profile-field">
                <TwentyFirstCenturySkills
                  value={formData.twentyFirstCenturySkills}
                  onChange={(next) => {
                    setFormData((prev) => ({ ...prev, twentyFirstCenturySkills: next }));
                    clearFieldError("twentyFirstCenturySkills");
                  }}
                  errors={fieldErrors}
                  t={t}
                />
              </div>
              <div className="profile-field">
                <TechnicalSkillsInformal
                  value={{ technicalSkillsInformal: formData.technicalSkillsInformal, technicalSkillsOther: formData.technicalSkillsOther }}
                  onChange={(next) => {
                    setFormData((prev) => ({ ...prev, ...next }));
                    clearFieldError("technicalSkillsInformal");
                    clearFieldError("technicalSkillsOther");
                  }}
                  errors={fieldErrors}
                  t={t}
                />
              </div>

              <div className="profile-field-grid">
                <div className="profile-field">
                  <label htmlFor="workExperience">Work Experience</label>
                  <select id="workExperience" name="workExperience" value={formData.workExperience} onChange={handleChange}>
                    <option value="">Select</option>
                    {WORK_EXPERIENCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{optionLabel(opt, t)}</option>
                    ))}
                  </select>
                  <small className="profile-field-hint">{t("profileOptions.workExperienceHint")}</small>
                </div>
                <div className="profile-field">
                  <label htmlFor="educationalAttainment"><FaUserGraduate /> Educational Attainment</label>
                  <select id="educationalAttainment" name="educationalAttainment" value={formData.educationalAttainment} onChange={handleChange}>
                    <option value="">Select</option>
                    {educationOptionsFor(formData.educationalAttainment).map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="profile-field">
                <NsrpFieldset id="currentlyInSchool" legend={t("nsrp.onboarding.inSchoolLegend")} error={fieldErrors.currentlyInSchool}>
                  <YesNoPills
                    value={formData.currentlyInSchool}
                    t={t}
                    onChange={(answer) => {
                      setFormData((prev) => ({ ...prev, currentlyInSchool: answer }));
                      clearFieldError("currentlyInSchool");
                    }}
                  />
                </NsrpFieldset>
              </div>

              {schoolOptions.length > 0 && (
                <div className="profile-field">
                  <label htmlFor="schoolAttended">School Attended</label>
                  <SearchableDropdown
                    id="schoolAttended"
                    value={formData.schoolAttended === OTHER_OPTION ? (formData.schoolAttendedOther || "") : (formData.schoolAttended || "")}
                    onChange={(v) => setFormData((prev) => ({ ...prev, schoolAttended: v, schoolAttendedOther: "" }))}
                    options={schoolOptions}
                    placeholder="Type or select your school"
                  />
                </div>
              )}
              {showCourseField && (
                <div className="profile-field">
                  <label htmlFor="course">Course</label>
                  <SearchableDropdown
                    id="course"
                    value={courseUnknown ? "" : (formData.course || "")}
                    onChange={(v) => setFormData((prev) => ({ ...prev, course: v }))}
                    options={courseSuggestions}
                    placeholder={courseUnknown ? "Not sure yet" : "Type to search or select a course"}
                    disabled={courseUnknown}
                  />
                  <label className="custom-checkbox-label" style={{ marginTop: "8px" }}>
                    <input
                      type="checkbox"
                      checked={courseUnknown}
                      onChange={(e) => toggleCourseUnknown(e.target.checked)}
                      className="custom-checkbox-input"
                    />
                    <span className="custom-checkbox-box"></span>
                    <span className="custom-checkbox-text">I'm not sure / don't know my course yet</span>
                  </label>
                </div>
              )}
              <div className="profile-field">
                <DateField
                  id="yearGraduated"
                  name="yearGraduated"
                  precision="month"
                  label="Year Graduated"
                  value={formData.yearGraduated}
                  onChange={(v) => setFormData((prev) => ({ ...prev, yearGraduated: v }))}
                />
              </div>
              <div className="profile-field">
                <label htmlFor="awardsHonors">{t("nsrp.onboarding.awardsHonors")}</label>
                <input id="awardsHonors" type="text" maxLength={300} name="awardsHonors" value={formData.awardsHonors} onChange={handleChange} />
              </div>

              <h3 className="profile-section-title">Language / Dialect Proficiency</h3>
              <LanguageProficiencyTable
                value={formData.languageProficiency}
                rows={formData.otherLanguages}
                onChange={(next) => setFormData((prev) => ({ ...prev, languageProficiency: next }))}
                onRowsChange={(next) => setFormData((prev) => ({ ...prev, otherLanguages: next }))}
              />

              <h3 className="profile-section-title">Work History</h3>
              {totalExperienceMonths(formData.workHistory) > 0 && (
                <p className="profile-section-hint" aria-live="polite">
                  Total work experience (worked out from the dates below): <strong>{formatExperience(totalExperienceMonths(formData.workHistory))}</strong>
                </p>
              )}
              <p className="profile-section-hint">{t("nsrp.onboarding.workHistoryHint")}</p>
              <div id="workHistory-section" {...workHistoryLeaveProps}>
              {formData.workHistory.map((entry, i) => (
                <div key={i} className="repeat-entry-card">
                  <div className="repeat-entry-card-header">
                    <span>Employer {i + 1}</span>
                    <button type="button" className="repeat-entry-remove" onClick={() => removeListItem("workHistory", i)}>Remove</button>
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label>Company Name</label>
                      <input type="text" value={entry.companyName || ""} onChange={(e) => updateListItem("workHistory", i, "companyName", e.target.value)} />
                    </div>
                    <div className="profile-field">
                      <label>Address (City/Municipality)</label>
                      <LocationAutosuggest
                        value={entry.address || ""}
                        onChange={(v) => updateListItem("workHistory", i, "address", v)}
                        placeholder="e.g. Boac, Marinduque"
                      />
                    </div>
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label>Position</label>
                      <Autosuggest
                        value={entry.position || ""}
                        onChange={(v) => updateListItem("workHistory", i, "position", v)}
                        options={PH_JOB_TITLES}
                        placeholder="e.g. Administrative Assistant"
                      />
                    </div>
                    <div className="profile-field">
                      <label>Employment Type</label>
                      <select value={entry.status || ""} onChange={(e) => updateListItem("workHistory", i, "status", e.target.value)}>
                        <option value="">Select</option>
                        {appointmentStatusOptionsFor(entry.status).map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <DateField
                        id={workHistoryFromField(i)}
                        name={workHistoryFromField(i)}
                        precision="month"
                        label={t("nsrp.onboarding.dateFrom")}
                        value={entry.dateFrom || ""}
                        onChange={(v) => updateWorkHistoryDate(i, "dateFrom", v)}
                        max={currentMonthIso()}
                        maxMessage={t("wizardErrors.workHistoryFromFuture")}
                        error={fieldErrors[workHistoryFromField(i)]}
                      />
                    </div>
                    <div className="profile-field">
                      <DateField
                        id={workHistoryToField(i)}
                        name={workHistoryToField(i)}
                        precision="month"
                        label={t("nsrp.onboarding.dateTo")}
                        value={entry.dateTo || ""}
                        onChange={(v) => updateWorkHistoryDate(i, "dateTo", v)}
                        min={monthValue(entry.dateFrom) || undefined}
                        minMessage={t("wizardErrors.workHistoryToBeforeFrom")}
                        error={fieldErrors[workHistoryToField(i)]}
                      />
                    </div>
                  </div>
                  {endedOverTenYearsAgo(entry) && (
                    <p className="profile-section-hint" role="status">{t("nsrp.onboarding.olderThanTenYears")}</p>
                  )}
                  <div className="profile-field">
                    <label>Industry</label>
                    <Autosuggest
                      value={entry.industry || ""}
                      onChange={(v) => updateListItem("workHistory", i, "industry", v)}
                      options={INDUSTRY_OPTIONS}
                      placeholder="Pick one or type your own"
                    />
                  </div>
                  <div className="profile-field">
                    <label>Main Responsibilities</label>
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={entry.responsibilities || ""}
                      onChange={(e) => updateListItem("workHistory", i, "responsibilities", e.target.value)}
                      placeholder="What did you mainly do in this job?"
                    />
                  </div>
                  <div className="profile-field">
                    <label>Relevant Skills</label>
                    <input
                      type="text"
                      maxLength={300}
                      value={entry.relevantSkills || ""}
                      onChange={(e) => updateListItem("workHistory", i, "relevantSkills", e.target.value)}
                      placeholder="e.g. Cashiering, MS Excel, customer service"
                    />
                  </div>
                </div>
              ))}
              </div>
              <button type="button" className="add-row-btn" onClick={() => addListItem("workHistory", { companyName: "", address: "", position: "", dateFrom: "", dateTo: "", status: "", industry: "", responsibilities: "", relevantSkills: "" })}>+ Add employer</button>

              <div className="profile-field">
                <label htmlFor="availabilityStatus">Availability Status</label>
                <select id="availabilityStatus" name="availabilityStatus" value={formData.availabilityStatus} onChange={handleChange}>
                  <option value="">Select status</option>
                  <option value="Actively Looking">Actively Looking</option>
                  <option value="Currently Employed">Currently Employed</option>
                  <option value="Open to Offers">Open to Offers</option>
                </select>
              </div>
            </div>
          )}

          {/* --- TRAINING & ELIGIBILITY TAB --- */}
          {activeTab === "training" && !isAdmin && !isEmployer && (
            <div className="profile-field-group">
              <h3 className="profile-section-title">Technical/Vocational Training</h3>
              <div className="profile-field">
                <NsrpFieldset id="currentlyInTraining" legend={t("nsrp.onboarding.inTrainingLegend")} error={fieldErrors.currentlyInTraining}>
                  <YesNoPills
                    value={formData.currentlyInTraining}
                    t={t}
                    onChange={(answer) => {
                      setFormData((prev) => ({ ...prev, currentlyInTraining: answer }));
                      clearFieldError("currentlyInTraining");
                    }}
                  />
                </NsrpFieldset>
              </div>
              {formData.vocationalTrainings.map((entry, i) => (
                <div key={i} className="repeat-entry-card">
                  <div className="repeat-entry-card-header">
                    <span>Training {i + 1}</span>
                    <button type="button" className="repeat-entry-remove" onClick={() => removeListItem("vocationalTrainings", i)}>Remove</button>
                  </div>
                  <div className="profile-field">
                    <label>Training/Vocational Course</label>
                    <input type="text" value={entry.course || ""} onChange={(e) => updateListItem("vocationalTrainings", i, "course", e.target.value)} />
                  </div>
                  <div className="profile-field">
                    <label>Training Institution</label>
                    <select value={entry.institution || ""} onChange={(e) => updateListItem("vocationalTrainings", i, "institution", e.target.value)}>
                      <option value="">Select</option>
                      {TECH_VOC_INSTITUTIONS.map((name) => <option key={name} value={name}>{name}</option>)}
                      <option value={OTHER_OPTION}>Others / Not Listed</option>
                    </select>
                  </div>
                  {entry.institution === OTHER_OPTION && (
                    <div className="profile-field">
                      <label>Institution Name</label>
                      <input type="text" value={entry.institutionOther || ""} onChange={(e) => updateListItem("vocationalTrainings", i, "institutionOther", e.target.value)} />
                    </div>
                  )}
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <DateField
                        id={trainingFromField(i)}
                        name={trainingFromField(i)}
                        label="Duration From"
                        value={entry.durationFrom || ""}
                        onChange={(v) => updateTrainingDate(i, "durationFrom", v)}
                        error={fieldErrors[trainingFromField(i)]}
                      />
                    </div>
                    <div className="profile-field">
                      <DateField
                        id={trainingToField(i)}
                        name={trainingToField(i)}
                        label="Duration To"
                        value={entry.durationTo || ""}
                        onChange={(v) => updateTrainingDate(i, "durationTo", v)}
                        min={/^\d{4}-\d{2}(-\d{2})?$/.test(entry.durationFrom || "") ? entry.durationFrom : undefined}
                        minMessage={t("wizardErrors.trainingToBeforeFrom")}
                        error={fieldErrors[trainingToField(i)]}
                      />
                    </div>
                  </div>
                  <div className="profile-field">
                    <label>Certificate Received</label>
                    <input type="text" placeholder="e.g. NC II" value={entry.certificate || ""} onChange={(e) => updateListItem("vocationalTrainings", i, "certificate", e.target.value)} />
                  </div>
                  <div className="profile-field">
                    <NsrpFieldset id={`trainingCompleted-${i}`} legend={t("nsrp.onboarding.completedLegend")}>
                      <YesNoPills
                        value={typeof entry.completed === "boolean" ? entry.completed : null}
                        t={t}
                        onChange={(answer) => updateListItem("vocationalTrainings", i, "completed", answer)}
                      />
                    </NsrpFieldset>
                  </div>
                </div>
              ))}
              <button type="button" className="add-row-btn" onClick={() => addListItem("vocationalTrainings", { course: "", institution: "", institutionOther: "", durationFrom: "", durationTo: "", certificate: "", completed: null })}>+ Add training</button>

              <h3 className="profile-section-title">Eligibility (Civil Service)</h3>
              {formData.eligibilities.map((entry, i) => (
                <div key={i} className="repeat-entry-card">
                  <div className="repeat-entry-card-header">
                    <span>Eligibility {i + 1}</span>
                    <button type="button" className="repeat-entry-remove" onClick={() => removeListItem("eligibilities", i)}>Remove</button>
                  </div>
                  <div className="profile-field">
                    <label htmlFor={eligibilityNameFieldName(i)}>Eligibility</label>
                    <div className={fieldErrors[eligibilityNameFieldName(i)] ? "ds-invalid-wrap" : undefined}>
                    <Autosuggest
                      id={eligibilityNameFieldName(i)}
                      enhanced
                      value={entry.name || ""}
                      onChange={(v) => {
                        updateListItem("eligibilities", i, "name", v);
                        clearFieldError(eligibilityNameFieldName(i));
                        // A date that is not one of the listed CSE exam dates cannot stay when the row becomes a CSE one.
                        if (isCseEligibility(v) && !isCseEligibility(entry.name) && entry.examDate && !isListedExamDate(entry.examDate)) {
                          updateListItem("eligibilities", i, "examDate", "");
                        }
                      }}
                      options={CIVIL_SERVICE_ELIGIBILITIES}
                      placeholder={t("suggest.placeholder")}
                      maxLength={120}
                    />
                    </div>
                    <FieldError id={eligibilityNameFieldName(i)} error={fieldErrors[eligibilityNameFieldName(i)]} />
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label htmlFor={ratingFieldName(i)}>Rating</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder={RATING_PLACEHOLDER}
                        name={ratingFieldName(i)}
                        {...ariaFor(fieldErrors, ratingFieldName(i))}
                        value={entry.rating || ""}
                        onChange={(e) => {
                          updateListItem("eligibilities", i, "rating", sanitizeRating(e.target.value));
                          clearFieldError(ratingFieldName(i));
                        }}
                        onBlur={() => {
                          const problem = ratingError(entry.rating);
                          if (problem) setFieldError(ratingFieldName(i), problem);
                        }}
                      />
                      <FieldError id={ratingFieldName(i)} error={fieldErrors[ratingFieldName(i)]} />
                    </div>
                    <div className="profile-field">
                      <EligibilityExamDate
                        id={`eligibility-date-${i}`}
                        label="Date of Examination"
                        entry={entry}
                        onChange={(v) => updateListItem("eligibilities", i, "examDate", v)}
                      />
                    </div>
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label htmlFor={`eligibility-license-${i}`}>{t("nsrp.onboarding.licenseNumber")}</label>
                      <input
                        id={`eligibility-license-${i}`}
                        type="text"
                        maxLength={50}
                        value={entry.licenseNumber || ""}
                        onChange={(e) => { updateListItem("eligibilities", i, "licenseNumber", e.target.value); clearFieldError(eligibilityNameFieldName(i)); }}
                      />
                    </div>
                    <div className="profile-field">
                      <DateField
                        id={`eligibility-expiry-${i}`}
                        label={t("nsrp.onboarding.expiryDate")}
                        value={entry.expiryDate || ""}
                        onChange={(v) => { updateListItem("eligibilities", i, "expiryDate", v); clearFieldError(eligibilityNameFieldName(i)); }}
                      />
                    </div>
                  </div>
                </div>
              ))}
              <button type="button" className="add-row-btn" onClick={() => addListItem("eligibilities", { name: "", rating: "", examDate: "", licenseNumber: "", expiryDate: "" })}>+ Add eligibility</button>

              <h3 className="profile-section-title">Professional License (PRC)</h3>
              {formData.professionalLicenses.map((entry, i) => (
                <div key={i} className="repeat-entry-card">
                  <div className="repeat-entry-card-header">
                    <span>License {i + 1}</span>
                    <button type="button" className="repeat-entry-remove" onClick={() => removeListItem("professionalLicenses", i)}>Remove</button>
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label htmlFor={`license-name-${i}`}>License</label>
                      <Autosuggest
                        id={`license-name-${i}`}
                        enhanced
                        showOnFocus
                        value={entry.name || ""}
                        onChange={(v) => updateListItem("professionalLicenses", i, "name", v)}
                        options={PRC_PROFESSIONS}
                        placeholder={t("suggest.placeholder")}
                        maxLength={120}
                      />
                    </div>
                    <div className="profile-field">
                      <DateField
                        id={`license-valid-until-${i}`}
                        label="Valid Until"
                        value={entry.validUntil || ""}
                        onChange={(v) => updateListItem("professionalLicenses", i, "validUntil", v)}
                      />
                    </div>
                  </div>
                </div>
              ))}
              <button type="button" className="add-row-btn" onClick={() => addListItem("professionalLicenses", { name: "", validUntil: "" })}>+ Add license</button>

              <h3 className="profile-section-title">{t("nsrp.onboarding.languageSectionTitle")}</h3>
              <LanguageCertifications
                value={formData.languageCertifications}
                onChange={(next) => {
                  setFormData((prev) => ({ ...prev, languageCertifications: next }));
                  clearFieldError("languageOthersLabel");
                  clearFieldError("languageCertifications");
                }}
                errors={fieldErrors}
                t={t}
              />
            </div>
          )}

          {/* --- NSRP TAB --- */}
          {activeTab === "nsrp" && !isAdmin && (
            <div className="profile-field-group">
              <h3 className="profile-section-title">NSRP Form Details</h3>
              {!isEmployer && (
                <>
                  <p className="profile-section-hint">
                    Civil status, citizenship, and place of birth are required to complete this section.
                  </p>
                  <details className="ep-why">
                    <summary>{t("profileEditor.whyWeAsk")}</summary>
                    <p className="profile-section-hint">
                      Everything else here — including religion and government ID numbers, which are
                      sensitive personal information — is optional; you can leave it blank. See our{" "}
                      <Link to="/privacy">Privacy Policy</Link> for how this data is used and protected.
                    </p>
                  </details>
                </>
              )}
              {isEmployer ? (
                <div className="profile-field-group">
                  <div className="profile-field">
                    <label htmlFor="tradeName">Trade Name</label>
                    <input id="tradeName" type="text" name="tradeName" value={formData.tradeName} onChange={handleChange} />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="acronym">Acronym</label>
                    <input id="acronym" type="text" name="acronym" value={formData.acronym} onChange={handleChange} />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="tin">TIN</label>
                    <input id="tin" type="text" name="tin" value={formData.tin} onChange={handleChange} />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="officeType">Office Type</label>
                    <select id="officeType" name="officeType" value={formData.officeType} onChange={handleChange}>
                      <option value="">Select</option>
                      {OFFICE_TYPE_OPTIONS.map(({ value, label }) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label htmlFor="employerClassificationType">Classification Type</label>
                      <select id="employerClassificationType" name="employerClassificationType" value={formData.employerClassificationType} onChange={handleChange}>
                        <option value="">Select</option>
                        {CLASSIFICATION_TYPE_OPTIONS.map(({ value, label }) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="profile-field">
                      <label htmlFor="employerClassificationSubtype">Subtype</label>
                      <select id="employerClassificationSubtype" name="employerClassificationSubtype" value={formData.employerClassificationSubtype} onChange={handleChange}>
                        <option value="">Select</option>
                        {(CLASSIFICATION_SUBTYPE_OPTIONS[formData.employerClassificationType] || []).map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="profile-field">
                    <label htmlFor="totalWorkforceSize">Total Workforce Size</label>
                    <select id="totalWorkforceSize" name="totalWorkforceSize" value={formData.totalWorkforceSize} onChange={handleChange}>
                      <option value="">Select</option>
                      {WORKFORCE_SIZE_OPTIONS.map(({ value, label }) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="profile-field">
                    <label>Business Address (Structured)</label>

                    <div className="business-address-sync-row">
                      <label className="custom-checkbox-label" htmlFor="useOnboardingAddress">
                        <input
                          id="useOnboardingAddress"
                          type="checkbox"
                          className="custom-checkbox-input"
                          checked={useOnboardingAddress}
                          disabled={!formData.businessAddress.trim()}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setUseOnboardingAddress(checked);
                            if (checked) {
                              const parsed = parseLocationValue(formData.businessAddress);
                              setFormData((prev) => ({
                                ...prev,
                                businessAddressStructured: {
                                  ...prev.businessAddressStructured,
                                  barangay: parsed.barangay || "",
                                  municipality: parsed.city || "",
                                  province: parsed.province || "",
                                  region: parsed.region || "",
                                },
                              }));
                            }
                          }}
                        />
                        <span className="custom-checkbox-box"></span>
                        <span className="custom-checkbox-text">
                          {formData.businessAddress.trim()
                            ? "Use my business address from onboarding"
                            : "Use my business address from onboarding (none on file — set it under Company Profile first)"}
                        </span>
                      </label>
                      <button
                        type="button"
                        className="repeat-entry-remove"
                        onClick={() => {
                          setUseOnboardingAddress(false);
                          setFormData((prev) => ({
                            ...prev,
                            businessAddressStructured: {
                              ...prev.businessAddressStructured,
                              barangay: "",
                              municipality: "",
                              province: "",
                              region: "",
                            },
                          }));
                        }}
                      >
                        Clear
                      </button>
                    </div>

                    <div style={{ display: "grid", gap: "0.5rem" }}>
                      <input
                        type="text"
                        placeholder="Street"
                        aria-invalid={addressTextInvalid(formData.businessAddressStructured.street, placeIndex) ? "true" : "false"}
                        value={formData.businessAddressStructured.street}
                        onChange={(e) => handleNestedChange("businessAddressStructured", "street", e.target.value)}
                      />
                      {addressTextInvalid(formData.businessAddressStructured.street, placeIndex) && <p className="pc-msg" role="alert">{t("places.addressInvalid")}</p>}
                      <LocationSelect
                        value={formData.businessAddressStructured}
                        onChange={(_loc, structured) => {
                          const nextAddress = structured || {
                            barangay: "",
                            municipality: "",
                            province: "",
                            region: "",
                          };
                          setFormData((prev) => ({
                            ...prev,
                            businessAddressStructured: {
                              ...prev.businessAddressStructured,
                              barangay: nextAddress.barangay || "",
                              municipality: nextAddress.city || nextAddress.municipality || "",
                              province: nextAddress.province || "",
                              region: nextAddress.region || "",
                            },
                          }));
                        }}
                        disabled={loading}
                        required={false}
                      />
                    </div>
                  </div>
                  <div className="profile-field">
                    <label htmlFor="ownerName">Owner / President Name</label>
                    <input id="ownerName" type="text" name="ownerName" value={formData.ownerName} onChange={handleChange} />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="contactPersonName">Authorized Contact Person</label>
                    <input id="contactPersonName" type="text" name="contactPersonName" value={formData.contactPersonName} onChange={handleChange} />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="contactPersonPosition">Contact Person Position</label>
                    <input id="contactPersonPosition" type="text" name="contactPersonPosition" value={formData.contactPersonPosition} onChange={handleChange} />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="fax">Fax</label>
                    <input id="fax" type="text" name="fax" value={formData.fax} onChange={handleChange} />
                  </div>
                </div>
              ) : (
                <div className="profile-field-group">
                  <div className="profile-field">
                    <label htmlFor="civilStatus">Civil Status</label>
                    <select id="civilStatus" name="civilStatus" value={formData.civilStatus} onChange={handleChange}>
                      <option value="">Select</option>
                      {civilStatusOptionsFor(formData.civilStatus).map((cs) => (
                        <option key={cs} value={cs}>{cs === CIVIL_STATUS_OTHER ? t("profile.civilStatus.other") : cs}</option>
                      ))}
                    </select>
                  </div>
                  {formData.civilStatus === CIVIL_STATUS_OTHER && (
                    <div className="profile-field">
                      <label htmlFor="civilStatusOther">{t("profile.civilStatus.specifyLabel")}</label>
                      <input
                        id="civilStatusOther"
                        type="text"
                        name="civilStatusOther"
                        value={formData.civilStatusOther}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  )}
                  <div className="profile-field">
                    <label htmlFor="placeOfBirth">Place of Birth</label>
                    <LocationAutosuggest
                      id="placeOfBirth"
                      value={formData.placeOfBirth}
                      onChange={(v) => setFormData(prev => ({ ...prev, placeOfBirth: v }))}
                      placeholder="Start typing a city or municipality..."
                    />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="citizenship">Citizenship</label>
                    <Autosuggest
                      id="citizenship"
                      enhanced
                      value={formData.citizenship}
                      onChange={(v) => setFormData((prev) => ({ ...prev, citizenship: v }))}
                      options={NATIONALITIES}
                      placeholder={t("suggest.placeholder")}
                      maxLength={50}
                    />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="religion">Religion (optional)</label>
                    <Autosuggest
                      id="religion"
                      value={formData.religion}
                      onChange={(v) => setFormData((prev) => ({ ...prev, religion: v }))}
                      options={RELIGIONS}
                      placeholder="Start typing..."
                    />
                  </div>
                  <h3 className="profile-section-title">Government ID Numbers</h3>
                  <p className="profile-section-hint">Select the IDs you have, then enter their numbers.</p>
                  <GovernmentIdNumbersField
                    variant="profile"
                    values={formData}
                    onChange={(key, value) => setFormData((prev) => ({ ...prev, [key]: value }))}
                  />
                  <div className="profile-field-grid">
                    <div className="profile-field">
                      <label>Height</label>
                      <HeightInput
                        value={formData.height}
                        onChange={(next) => setFormData((prev) => ({ ...prev, height: next }))}
                        unit={formData.heightUnit || "cm"}
                        onUnitChange={(next) => setFormData((prev) => ({ ...prev, heightUnit: next }))}
                      />
                    </div>
                    <div className="profile-field">
                      <label>Weight</label>
                      <WeightInput
                        value={formData.weight}
                        onChange={(next) => setFormData((prev) => ({ ...prev, weight: next }))}
                        unit={formData.weightUnit || "kg"}
                        onUnitChange={(next) => setFormData((prev) => ({ ...prev, weightUnit: next }))}
                      />
                    </div>
                  </div>
                  <div className="profile-field">
                    <label htmlFor="landline">Landline</label>
                    <input id="landline" type="tel" name="landline" value={formData.landline} onChange={handleChange} />
                  </div>
                  <div className="profile-field">
                    <PhoneInput
                      id="mobileSecondary"
                      name="mobileSecondary"
                      label="Secondary Mobile"
                      value={formData.mobileSecondary}
                      onChange={handlePhoneChange("mobileSecondary")}
                      error={fieldErrors.mobileSecondary}
                    />
                  </div>

                  <div className="profile-field">
                    <label>Present Address</label>
                    <input
                      type="text"
                      placeholder="Street"
                      aria-invalid={addressTextInvalid(formData.presentAddress.street, placeIndex) ? "true" : "false"}
                      value={formData.presentAddress.street}
                      onChange={(e) => handleNestedChange("presentAddress", "street", e.target.value)}
                    />
                    {addressTextInvalid(formData.presentAddress.street, placeIndex) && <p className="pc-msg" role="alert">{t("places.addressInvalid")}</p>}
                    <LocationSelect
                      value={formData.presentAddress}
                      onChange={(_loc, structured) => {
                        const nextAddress = structured || {
                          barangay: "",
                          municipality: "",
                          province: "",
                          region: "",
                        };
                        setFormData((prev) => ({
                          ...prev,
                          presentAddress: {
                            ...prev.presentAddress,
                            barangay: nextAddress.barangay || "",
                            municipality: nextAddress.city || nextAddress.municipality || "",
                            province: nextAddress.province || "",
                            region: nextAddress.region || "",
                          },
                        }));
                      }}
                      disabled={loading}
                      required={false}
                    />
                  </div>

                  <div className="profile-field">
                    <label>Permanent Address</label>
                    <label className="custom-checkbox-label" htmlFor="permanentSameAsPresent">
                      <input
                        id="permanentSameAsPresent"
                        type="checkbox"
                        className="custom-checkbox-input"
                        checked={permanentSameAsPresent}
                        onChange={(e) => setPermanentSameAsPresent(e.target.checked)}
                      />
                      <span className="custom-checkbox-box"></span>
                      <span className="custom-checkbox-text">{t("nsrp.profile.permanentSameAsPresent")}</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Street"
                      aria-invalid={addressTextInvalid(formData.permanentAddress.street, placeIndex) ? "true" : "false"}
                      value={formData.permanentAddress.street}
                      onChange={(e) => handleNestedChange("permanentAddress", "street", e.target.value)}
                    />
                    {addressTextInvalid(formData.permanentAddress.street, placeIndex) && <p className="pc-msg" role="alert">{t("places.addressInvalid")}</p>}
                    <LocationSelect
                      value={formData.permanentAddress}
                      onChange={(_loc, structured) => {
                        const nextAddress = structured || {
                          barangay: "",
                          municipality: "",
                          province: "",
                          region: "",
                        };
                        setFormData((prev) => ({
                          ...prev,
                          permanentAddress: {
                            ...prev.permanentAddress,
                            barangay: nextAddress.barangay || "",
                            municipality: nextAddress.city || nextAddress.municipality || "",
                            province: nextAddress.province || "",
                            region: nextAddress.region || "",
                          },
                        }));
                      }}
                      disabled={loading}
                      required={false}
                    />
                  </div>

                  <div className="profile-field">
                    <label>Disability (select all that apply)</label>
                    <div className="checkbox-group">
                      {["Hearing", "Physical", "Speech", "Visual", OTHERS].map((d) => (
                        <label key={d} className="custom-checkbox-label">
                          <input
                            type="checkbox"
                            checked={formData.disability.includes(d)}
                            onChange={() => { toggleDisabilityType(d); if (d === OTHERS) clearFieldError("disabilityOther"); }}
                            className="custom-checkbox-input"
                          />
                          <span className="custom-checkbox-box"></span>
                          <span className="custom-checkbox-text">{d === OTHERS ? t("nsrp.onboarding.disabilityOthers") : d}</span>
                        </label>
                      ))}
                    </div>
                    {formData.disability.includes(OTHERS) && (
                      <div className="profile-field">
                        <label htmlFor="disabilityOther">{t("nsrp.onboarding.disabilityOtherLabel")}</label>
                        <input
                          type="text"
                          maxLength={100}
                          name="disabilityOther"
                          {...ariaFor(fieldErrors, "disabilityOther")}
                          value={formData.disabilityOther}
                          onChange={handleChange}
                        />
                        <FieldError id="disabilityOther" error={fieldErrors.disabilityOther} />
                      </div>
                    )}
                    {/* Explicit "no disability" / "declined to answer" — kept apart
                        from the checkboxes above so an empty disability array only
                        ever means "not asked yet", never "asked and the answer was no". */}
                    <div className="checkbox-group" style={{ marginTop: "8px" }}>
                      {["None", "Prefer not to say"].map((sentinel) => (
                        <label key={sentinel} className="custom-checkbox-label">
                          <input
                            type="checkbox"
                            checked={formData.disability.includes(sentinel)}
                            onChange={() => setDisabilitySentinel(sentinel)}
                            className="custom-checkbox-input"
                          />
                          <span className="custom-checkbox-box"></span>
                          <span className="custom-checkbox-text">{sentinel === "None" ? "No disability" : sentinel}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="profile-field">
                    <label>4Ps Beneficiary</label>
                    <div className="pill-row">
                      <button type="button" className={`pill-btn ${formData.is4psBeneficiary === true ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, is4psBeneficiary: true }))}>Yes</button>
                      <button type="button" className={`pill-btn ${formData.is4psBeneficiary === false ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, is4psBeneficiary: false }))}>No</button>
                    </div>
                  </div>
                  {formData.is4psBeneficiary && (
                    <div className="profile-field">
                      <label htmlFor="_4psHouseholdId">4Ps Household ID</label>
                      <input id="_4psHouseholdId" type="text" name="_4psHouseholdId" value={formData._4psHouseholdId} onChange={handleChange} />
                    </div>
                  )}

                  <div className="profile-field">
                    <label>Are you an OFW?</label>
                    <div className="pill-row">
                      <button type="button" className={`pill-btn ${formData.isOfw === true ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, isOfw: true }))}>Yes</button>
                      <button type="button" className={`pill-btn ${formData.isOfw === false ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, isOfw: false }))}>No</button>
                    </div>
                  </div>
                  {formData.isOfw && (
                    <>
                      <div className="profile-field">
                        <label>Repatriated / planning to return to PH?</label>
                        <div className="pill-row">
                          <button type="button" className={`pill-btn ${formData.isRepatriated === true ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, isRepatriated: true }))}>Yes</button>
                          <button type="button" className={`pill-btn ${formData.isRepatriated === false ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, isRepatriated: false }))}>No</button>
                        </div>
                      </div>
                      {formData.isRepatriated && (
                        <div className="profile-field">
                          <label htmlFor="repatriationIntent">Repatriation Intent</label>
                          <input id="repatriationIntent" type="text" name="repatriationIntent" value={formData.repatriationIntent} onChange={handleChange} placeholder="e.g., Return to PH to work" />
                        </div>
                      )}
                      <div className="profile-field-grid">
                        <div className="profile-field">
                          <label htmlFor="passportNo">Passport No.</label>
                          <input id="passportNo" type="text" name="passportNo" value={formData.passportNo} onChange={handleChange} />
                        </div>
                        <div className="profile-field">
                          <DateField
                            id="passportExpiryDate"
                            name="passportExpiryDate"
                            label="Passport Expiry Date"
                            value={formData.passportExpiryDate}
                            onChange={(v) => setFormData((prev) => ({ ...prev, passportExpiryDate: v }))}
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="profile-field">
                    <label>Employment Status</label>
                    <div className="pill-row">
                      <button type="button" className={`pill-btn ${formData.employmentStatus === "employed" ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, employmentStatus: "employed" }))}>Employed</button>
                      <button type="button" className={`pill-btn ${formData.employmentStatus === "unemployed" ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, employmentStatus: "unemployed" }))}>Unemployed</button>
                      <button type="button" aria-pressed={formData.employmentStatus === EMPLOYMENT_STATUS_NOT_APPLICABLE} className={`pill-btn ${formData.employmentStatus === EMPLOYMENT_STATUS_NOT_APPLICABLE ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, employmentStatus: EMPLOYMENT_STATUS_NOT_APPLICABLE, employmentType: "", unemploymentReason: "", laidoffCountry: "" }))}>{t("profileOptions.employmentStatusNotApplicable")}</button>
                      <button type="button" aria-pressed={formData.employmentStatus === EMPLOYMENT_STATUS_PREFER_NOT_TO_SAY} className={`pill-btn ${formData.employmentStatus === EMPLOYMENT_STATUS_PREFER_NOT_TO_SAY ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, employmentStatus: EMPLOYMENT_STATUS_PREFER_NOT_TO_SAY }))}>{t("profileOptions.preferNotToSay")}</button>
                    </div>
                  </div>
                  {formData.employmentStatus === "employed" && (
                    <div className="profile-field">
                      <label>Employment Type</label>
                      <div className="pill-row">
                        <button type="button" className={`pill-btn ${formData.employmentType === "wage" ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, employmentType: "wage" }))}>Wage</button>
                        <button type="button" className={`pill-btn ${formData.employmentType === "self" ? "active" : ""}`} onClick={() => setFormData((prev) => ({ ...prev, employmentType: "self" }))}>Self</button>
                      </div>
                    </div>
                  )}
                  {formData.employmentStatus === "unemployed" && (
                    <>
                      <div className="profile-field">
                        <label htmlFor="unemploymentReason">Reason for Unemployment</label>
                        <select id="unemploymentReason" name="unemploymentReason" value={formData.unemploymentReason} onChange={handleChange}>
                          <option value="">Select</option>
                          {UNEMPLOYMENT_REASON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{optionLabel(opt, t)}</option>
                          ))}
                        </select>
                      </div>
                      {formData.unemploymentReason === "laidoff_abroad" && (
                        <div className="profile-field">
                          <label htmlFor="laidoffCountry">Country</label>
                          <input id="laidoffCountry" type="text" name="laidoffCountry" value={formData.laidoffCountry} onChange={handleChange} />
                        </div>
                      )}
                    </>
                  )}

                  <h3 className="profile-section-title">{t("nsrp.onboarding.lookingSectionTitle")}</h3>
                  <ActivelyLookingFields
                    value={{
                      activelyLookingForWork: formData.activelyLookingForWork,
                      lookingDuration: formData.lookingDuration,
                      willingToWorkImmediately: formData.willingToWorkImmediately,
                      availableWhen: formData.availableWhen,
                    }}
                    onChange={(next) => {
                      setFormData((prev) => ({ ...prev, ...next }));
                      ["activelyLookingForWork", "lookingDuration", "willingToWorkImmediately", "availableWhen"].forEach(clearFieldError);
                    }}
                    errors={fieldErrors}
                    t={t}
                  />
                </div>
              )}
            </div>
          )}

          {/* --- DOCUMENTS TAB --- */}
          {activeTab === "documents" && !isAdmin && (
            <div className="profile-field-group">
              <h3 className="profile-section-title"><FaFileAlt /> Documents</h3>
              {isEmployer ? (
                <>
                  {(user?.verificationStatus === "pending" || user?.verificationStatus === "verified") && (
                    <p className="profile-hint">
                      {user.verificationStatus === "pending"
                        ? "Your documents are under review — they can't be changed until LMD Admin makes a decision."
                        : "Your account is verified and these documents are locked."}
                    </p>
                  )}
                  <FileDropzone
                    id="businessPermitUpload"
                    label="Business Permit"
                    hint="Accepted formats: PDF, DOC, JPG, PNG. Max 10 MB."
                    file={businessPermitFile}
                    existingUrl={existingBusinessPermit}
                    disabled={user?.verificationStatus === "pending" || user?.verificationStatus === "verified"}
                    onFileSelect={(file) => {
                      setBusinessPermitFile(file);
                      setDocumentClearFlags((prev) => ({ ...prev, businessPermit: false }));
                    }}
                    onRemove={() => {
                      setBusinessPermitFile(null);
                      setDocumentClearFlags((prev) => ({ ...prev, businessPermit: true }));
                    }}
                  />
                  <FileDropzone
                    id="registrationDocUpload"
                    label="DTI / SEC Registration"
                    hint="Accepted formats: PDF, DOC, JPG, PNG. Max 10 MB."
                    file={registrationDocFile}
                    existingUrl={existingRegistrationDoc}
                    disabled={user?.verificationStatus === "pending" || user?.verificationStatus === "verified"}
                    onFileSelect={(file) => {
                      setRegistrationDocFile(file);
                      setDocumentClearFlags((prev) => ({ ...prev, registrationDoc: false }));
                    }}
                    onRemove={() => {
                      setRegistrationDocFile(null);
                      setDocumentClearFlags((prev) => ({ ...prev, registrationDoc: true }));
                    }}
                  />

                  <div className="employer-verify-block">
                    <h4>Verification</h4>
                    <p className="profile-hint">
                      Current status: <strong>{user?.verificationStatus || "unverified"}</strong>
                    </p>
                    {["rejected", "resubmission_required"].includes(user?.verificationStatus) && user?.verificationNote ? (
                      <p className="profile-error-text">Admin note: {user.verificationNote}</p>
                    ) : null}
                    {user?.verificationStatus === "pending" ? (
                      <p className="profile-hint">
                        Your documents are under review by LMD Admin. You&apos;ll be notified and messaged with the result.
                      </p>
                    ) : user?.verificationStatus === "under_review" ? (
                      <p className="profile-hint">
                        An admin has started actively reviewing your documents. You&apos;ll be notified and messaged with the result.
                      </p>
                    ) : user?.verificationStatus === "verified" ? (
                      <p className="profile-hint">Your account is verified — you can post job vacancies.</p>
                    ) : (
                      <>
                        <p className="profile-hint">
                          {user?.verificationStatus === "resubmission_required"
                            ? "Update your documents per the note above, then resubmit for admin review."
                            : "Save your profile after adding both documents, then submit them for admin review."}
                        </p>
                        <button
                          type="button"
                          className="profile-save-btn"
                          disabled={verifySubmitting || !existingBusinessPermit || !existingRegistrationDoc}
                          onClick={handleSubmitVerification}
                        >
                          {verifySubmitting ? "Submitting…" : "Submit documents for review"}
                        </button>
                      </>
                    )}
                    {verifyMsg ? <p className="profile-hint">{verifyMsg}</p> : null}
                  </div>
                </>
              ) : (
                <>
                  <FileDropzone
                    id="profileUpload"
                    label="Resume"
                    hint="Accepted formats: PDF, DOC, JPG, PNG. Max 10 MB."
                    file={resumeFile}
                    existingUrl={existingResume}
                    onFileSelect={(file) => {
                      setResumeFile(file);
                      setDocumentClearFlags((prev) => ({ ...prev, resume: false }));
                    }}
                    onRemove={() => {
                      setResumeFile(null);
                      setDocumentClearFlags((prev) => ({ ...prev, resume: true }));
                    }}
                  />
                  <h3 className="profile-section-title">Government ID</h3>
                  <IdOcrReview initialOcr={user?.governmentIdOcr} onConfirmed={() => reloadGovernmentId()} />
                  <GovernmentIdSection
                    value={govIdValue}
                    onChange={updateGovernmentId}
                    files={govIdFiles}
                    onFileChange={changeGovernmentIdFile}
                    existing={govIdExisting}
                    errors={govIdErrors}
                    typeOptions={GOVERNMENT_ID_TYPES}
                    disabled={govIdSaving}
                    fileVersion={govIdFileVersion}
                  />
                  <div className="gid-save-row">
                    <button type="button" className="gid-save-btn" onClick={saveGovernmentId} disabled={govIdSaving || !govIdValue.idType}>
                      {govIdSaving ? "Saving ID..." : "Save Government ID"}
                    </button>
                    <span className="profile-section-hint">Saved separately from the rest of your profile.</span>
                  </div>

                  <h3 className="profile-section-title">{t("nsrp.profile.consentSection")}</h3>
                  {nsrpConsentAt ? (
                    <>
                      <p className="profile-hint" role="status">
                        {t("nsrp.profile.consentRecorded", { date: new Date(nsrpConsentAt).toLocaleDateString(i18n.language, { year: "numeric", month: "long", day: "numeric" }) })}
                      </p>
                      <p className="profile-section-hint">{t("nsrp.profile.consentAgain")}</p>
                    </>
                  ) : null}
                  <NsrpConsent
                    value={nsrpConsent}
                    onChange={(checked) => { setNsrpConsent(checked); clearFieldError("nsrpConsent"); }}
                    errors={fieldErrors}
                    t={t}
                  />
                </>
              )}
            </div>
          )}
          </div>
          </div>
        </form>

        <div className="editprofile-footer">
          <div className="editprofile-footer-inner">
            {error && <p className="editprofile-footer-error" aria-hidden="true">{error}</p>}
            <p className={`ep-savestate ${isDirty ? "is-dirty" : ""}`} role="status" aria-live="polite">
              <span className="ep-savestate__dot" aria-hidden="true" />
              <span>{isDirty ? t("profileEditor.unsaved") : t("profileEditor.allSaved")}</span>
              <span className="ep-savestate__note">{t("profileEditor.savedNote")}</span>
            </p>
            <button type="button" className="ep-discard-btn" onClick={handleDiscard} disabled={loading || !isDirty}>
              {t("profileEditor.discard")}
            </button>
            <button type="submit" form="edit-profile-form" disabled={loading} className="profile-save-btn">
              <FaSave /> {loading ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
