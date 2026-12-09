const xss = require('xss');
const User = require('../models/User');
const { enforce: enforcePasswordPolicy } = require('../utils/passwordPolicy');
const { parsePhone, phoneMessage, allowLandlineForRole } = require('../utils/phone');
const {
  EMPLOYMENT_STATUS_VALUES,
  EMPLOYMENT_TYPE_VALUES,
  UNEMPLOYMENT_REASON_VALUES,
} = require('../utils/enumValues');
const { guardNsrpRev3 } = require('../utils/nsrpRev3Guard');

// ============ SANITIZATION ============
const sanitizeInput = (value) => {
  if (typeof value === 'string') {
    return xss(value.trim());
  }
  return value;
};

// Credential/token fields must reach bcrypt (or a token comparison) exactly
// as the caller sent them. Running them through xss()+trim() here would
// silently alter what actually gets hashed/compared — encoding characters
// like <, >, &, " in a chosen password, or trimming intentional leading/
// trailing whitespace — without the user ever knowing their password was
// changed out from under them.
const NEVER_SANITIZE_FIELDS = /password|token/i;

const sanitizeRequestBody = (req, res, next) => {
  if (req.body) {
    Object.keys(req.body).forEach(key => {
      if (NEVER_SANITIZE_FIELDS.test(key)) return;
      if (typeof req.body[key] === 'string') {
        req.body[key] = sanitizeInput(req.body[key]);
      } else if (Array.isArray(req.body[key])) {
        req.body[key] = req.body[key].map(item => 
          typeof item === 'string' ? sanitizeInput(item) : item
        );
      } else if (typeof req.body[key] === 'object' && req.body[key] !== null) {
        const sanitizeObject = (obj) => {
          if (!obj || typeof obj !== 'object') return obj;
          const sanitized = {};
          for (const [k, v] of Object.entries(obj)) {
            if (typeof v === 'string') {
              sanitized[k] = sanitizeInput(v);
            } else if (Array.isArray(v)) {
              sanitized[k] = v.map(item => typeof item === 'string' ? sanitizeInput(item) : item);
            } else if (typeof v === 'object' && v !== null) {
              sanitized[k] = sanitizeObject(v);
            } else {
              sanitized[k] = v;
            }
          }
          return sanitized;
        };
        req.body[key] = sanitizeObject(req.body[key]);
      }
    });
  }
  next();
};

const sanitizeQueryParams = (req, res, next) => {
  if (req.query) {
    Object.keys(req.query).forEach(key => {
      if (typeof req.query[key] === 'string') {
        req.query[key] = req.query[key].replace(/[\[\]{}()$]/g, '');
        req.query[key] = sanitizeInput(req.query[key]);
      }
    });
  }
  next();
};

// ============ USER VALIDATIONS ============
const validateUserUpdate = (req, res, next) => {
  const { 
    name, email, phone, address, bio,
    civilStatus, civilStatusOther, placeOfBirth, citizenship, height, weight,
    landline, mobileSecondary,
    presentAddress, permanentAddress,
    disability, is4psBeneficiary, _4psHouseholdId,
    isOfw, isRepatriated, repatriationIntent,
    employmentStatus, employmentType, unemploymentReason, laidoffCountry,
    tradeName, acronym, tin, officeType, employerClassification,
    totalWorkforceSize, companySize, ownerName, contactPersonName, contactPersonPosition, fax
  } = req.body;
  const errors = [];
  // Set when the first problem is a coded field problem, so the client can mark
  // the field. Additive: `errors` and `message` keep their existing meaning.
  let firstCode = null;
  let firstField = null;
  const addCoded = (code, field, text) => {
    if (!firstCode) { firstCode = code; firstField = field; }
    errors.push(text || phoneMessage(code));
  };

  if (name !== undefined) {
    if (name.length < 2 || name.length > 50) {
      errors.push('Name must be between 2 and 50 characters');
    }
    if (!/^[a-zA-Z\s\-']+$/.test(name)) {
      errors.push('Name can only contain letters, spaces, hyphens, and apostrophes');
    }
  }
  
  // An empty string is tolerated (old clients send it for an email-less
  // account); the model setter discards it, and email is immutable here anyway.
  if (email !== undefined && email !== '' && !/^\S+@\S+\.\S+$/.test(email)) {
    errors.push('Please provide a valid email');
  }
  
  if (phone !== undefined && phone) {
    const parsed = parsePhone(phone, { allowLandline: allowLandlineForRole(req.user?.role) });
    if (!parsed.ok) addCoded(parsed.code, 'phone');
  }

  if (address !== undefined && address && address.length > 200) {
    errors.push('Address is too long');
  }
  
  if (bio !== undefined && bio && bio.length > 500) {
    errors.push('Bio cannot exceed 500 characters');
  }

  if (req.user?.role === 'jobseeker' || !req.user) {
    // Allow-list kept in sync with client/src/constants/civilStatus.js's
    // CIVIL_STATUS_OPTIONS (which already included "Live-in" and "Prefer not
    // to say" in the UI; "Other" added for items 14/15's "please specify"
    // fallback). Truthy-guarded like every other optional field on this
    // route, so an explicitly blank/cleared civilStatus is "not provided"
    // rather than a 400.
    if (civilStatus !== undefined && civilStatus && !["Divorced", "Live-in", "Married", "Other", "Separated", "Single", "Widowed", "Prefer not to say"].includes(civilStatus)) {
      errors.push('Invalid civil status');
    }
    // "Other, please specify" fallback (items 14/15) — mirrors governmentIdTypeOther's
    // shape; civil status itself is required during onboarding, so its free-text
    // companion is required too once "Other" is the selected value.
    if (civilStatus === "Other" && (!civilStatusOther || !String(civilStatusOther).trim())) {
      errors.push('Please specify your civil status');
    }
    if (placeOfBirth !== undefined && placeOfBirth && placeOfBirth.length > 100) {
      errors.push('Place of birth too long');
    }
    if (citizenship !== undefined && citizenship && citizenship.length > 50) {
      errors.push('Citizenship too long');
    }
    if (height !== undefined && height && (isNaN(parseFloat(height)) || parseFloat(height) < 50 || parseFloat(height) > 300)) {
      errors.push('Height must be a number between 50 and 300 cm');
    }
    if (weight !== undefined && weight && (isNaN(parseFloat(weight)) || parseFloat(weight) < 10 || parseFloat(weight) > 500)) {
      errors.push('Weight must be a number between 10 and 500 kg');
    }
    // Optional field: a value that's only punctuation (someone typing "-" or
    // "n/a" as a placeholder for "none") has no digits once stripped, so it's
    // treated as not provided rather than rejected as a malformed number.
    if (landline !== undefined && landline && landline.replace(/\D/g, '') && !/^[0-9+\-\s()]{7,15}$/.test(landline)) {
      errors.push('Invalid landline format');
    }
    if (mobileSecondary !== undefined && mobileSecondary && String(mobileSecondary).replace(/\D/g, '')) {
      const parsed = parsePhone(mobileSecondary, { allowLandline: false });
      if (!parsed.ok) addCoded(parsed.code, 'mobileSecondary');
    }
    if (disability !== undefined && !Array.isArray(disability)) {
      errors.push('Disability must be an array');
    } else if (disability) {
      // NSRP Form 1 Rev 3 prints "Others, specify" for disability, so "Others" is accepted
      // again (its text is disabilityOther); "None" and "Prefer not to say" are the explicit
      // answers the profile form sends.
      const validDisabilities = ["Visual", "Hearing", "Speech", "Physical", "Others", "None", "Prefer not to say"];
      for (const d of disability) {
        if (!validDisabilities.includes(d)) {
          errors.push('Invalid disability type');
          break;
        }
      }
    }
    if (is4psBeneficiary !== undefined && typeof is4psBeneficiary !== 'boolean' && is4psBeneficiary !== 'true' && is4psBeneficiary !== 'false') {
      errors.push('4Ps beneficiary must be a boolean');
    }
    if (_4psHouseholdId !== undefined && _4psHouseholdId && _4psHouseholdId.length > 20) {
      errors.push('4Ps household ID too long');
    }
    if (isOfw !== undefined && typeof isOfw !== 'boolean' && isOfw !== 'true' && isOfw !== 'false') {
      errors.push('OFW status must be a boolean');
    }
    if (isRepatriated !== undefined && typeof isRepatriated !== 'boolean' && isRepatriated !== 'true' && isRepatriated !== 'false') {
      errors.push('Repatriated status must be a boolean');
    }
    if (repatriationIntent !== undefined && repatriationIntent && repatriationIntent.length > 200) {
      errors.push('Repatriation intent too long');
    }
    if (employmentStatus !== undefined && !EMPLOYMENT_STATUS_VALUES.includes(employmentStatus)) {
      addCoded('ENUM_INVALID', 'employmentStatus', 'Invalid employment status');
    }
    if (employmentType !== undefined && employmentType && !EMPLOYMENT_TYPE_VALUES.includes(employmentType)) {
      addCoded('ENUM_INVALID', 'employmentType', 'Invalid employment type');
    }
    if (unemploymentReason !== undefined && unemploymentReason) {
      if (!UNEMPLOYMENT_REASON_VALUES.includes(unemploymentReason)) {
        addCoded('ENUM_INVALID', 'unemploymentReason', 'Invalid unemployment reason');
      }
    }
    if (laidoffCountry !== undefined && laidoffCountry && laidoffCountry.length > 50) {
      errors.push('Laid off country too long');
    }
    // NSRP Form 1 Rev 3 fields (lists, exact-five skills, "Others" text, yes/no answers).
    // The profile route re-checks the same rules in authController.updateProfile.
    const rev3 = guardNsrpRev3(req.body, 'jobseeker');
    if (!rev3.ok) addCoded(rev3.error.code, rev3.error.field, rev3.error.message);
  }

  if (req.user?.role === 'employer' || !req.user) {
    if (tradeName !== undefined && tradeName && tradeName.length > 100) {
      errors.push('Trade name too long');
    }
    if (acronym !== undefined && acronym && acronym.length > 20) {
      errors.push('Acronym too long');
    }
    if (tin !== undefined && tin) {
      // Optional field: a value that's only punctuation (e.g. someone typing
      // "-" as a placeholder for "none") has no digits once dashes are
      // stripped, so it's treated as not provided rather than rejected.
      const tinDigits = tin.replace(/-/g, '');
      if (tinDigits && !/^\d{9,12}$/.test(tinDigits)) {
        errors.push('Invalid TIN format (should be 9-12 digits)');
      }
    }
    if (officeType !== undefined && officeType && !["main", "branch"].includes(officeType)) {
      errors.push('Invalid office type');
    }
    if (employerClassification !== undefined && employerClassification) {
      if (typeof employerClassification !== 'object') {
        errors.push('Employer classification must be an object');
      } else {
        const { type, subtype } = employerClassification;
        if (type && !["public", "private"].includes(type)) {
          errors.push('Invalid employer classification type');
        }
        const validPublicSubtypes = ["NGA", "LGU", "GOCC", "SUC/LUC"];
        const validPrivateSubtypes = ["Direct Hire", "Local Recruitment Agency", "Overseas Recruitment Agency", "D.O. 174 Contractor"];
        if (subtype) {
          if (type === 'public' && !validPublicSubtypes.includes(subtype)) {
            errors.push('Invalid public subtype');
          } else if (type === 'private' && !validPrivateSubtypes.includes(subtype)) {
            errors.push('Invalid private subtype');
          } else if (!type) {
            errors.push('Classification type required when subtype provided');
          }
        }
      }
    }
    const normalizedTotalWorkforceSize = User.normalizeCompanySize(totalWorkforceSize);
    const normalizedCompanySize = User.normalizeCompanySize(companySize);

    if (totalWorkforceSize !== undefined && totalWorkforceSize && !["micro", "small", "medium", "large"].includes(normalizedTotalWorkforceSize)) {
      errors.push('Invalid workforce size');
    }
    // companySize shares the same NSRP / DOLE MSME bands as totalWorkforceSize.
    if (companySize !== undefined && companySize && !["micro", "small", "medium", "large"].includes(normalizedCompanySize)) {
      errors.push('Invalid company size');
    }
    if (ownerName !== undefined && ownerName && ownerName.length > 100) {
      errors.push('Owner name too long');
    }
    if (contactPersonName !== undefined && contactPersonName && contactPersonName.length > 100) {
      errors.push('Contact person name too long');
    }
    if (contactPersonPosition !== undefined && contactPersonPosition && contactPersonPosition.length > 100) {
      errors.push('Contact person position too long');
    }
    if (fax !== undefined && fax && fax.replace(/\D/g, '') && !/^[0-9+\-\s()]{7,15}$/.test(fax)) {
      errors.push('Invalid fax format');
    }
  }

  if (errors.length > 0) {
    // Every caller of this route already reads `err.response.data.message`
    // for its error toast — without this, only `.errors` (the full list)
    // was sent back, so every one of those callers silently fell through to
    // a generic "something went wrong" message instead of the real reason.
    return res.status(400).json({
      errors,
      message: errors[0],
      ...(firstCode ? { code: firstCode, field: firstField } : {}),
    });
  }

  next();
};

const validatePasswordChange = (req, res, next) => {
  const { currentPassword, newPassword, confirmPassword } = req.body;
  const errors = [];

  if (!currentPassword) {
    errors.push('Current password is required');
  }
  
  if (!newPassword || newPassword.length < 8) {
    errors.push('New password must be at least 8 characters');
  }
  
  // One special-character set across register and change (the register set is a
  // superset of the old change set, so nothing valid before is rejected now).
  if (newPassword && !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*(),.?":{}|<>])/.test(newPassword)) {
    errors.push('Password must contain uppercase, lowercase, number, and special character');
  }
  
  if (newPassword !== confirmPassword) {
    errors.push('Passwords do not match');
  }

  if (errors.length > 0) {
    return res.status(400).json({ errors, message: errors[0] });
  }
  
  next();
};

const validateMongoId = (paramName = 'id') => {
  return (req, res, next) => {
    const id = req.params[paramName];
    if (!id || !/^[a-fA-F0-9]{24}$/.test(id)) {
      return res.status(400).json({ message: `Invalid ${paramName} format` });
    }
    next();
  };
};

const validateRequest = (req, res, next) => {
  next();
};

const validateUserRegistration = (req, res, next) => {
  const { name, email, password, phone } = req.body;
  // Username-only sign-up (jobseekers, behind USERNAME_SIGNUP_ENABLED) has no
  // email field; the route has already refused the mode when the flag is off.
  // Only the jobseeker route (/register) honours it; /register/employer ignores it.
  const usernameMode = req.body.signupMode === 'username' && req.path === '/register';
  const errors = [];

  if (!name || name.length < 2 || name.length > 50) {
    errors.push('Name must be between 2 and 50 characters');
  }

  if (!usernameMode && (!email || !/^\S+@\S+\.\S+$/.test(email))) {
    errors.push('Please provide a valid email');
  }
  
  if (!password || password.length < 8) {
    errors.push('Password must be at least 8 characters');
  }
  
  if (password && !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*(),.?":{}|<>])/.test(password)) {
    errors.push('Password must contain uppercase, lowercase, number, and special character');
  }
  
  if (phone) {
    const parsed = parsePhone(phone, { allowLandline: true });
    if (!parsed.ok) errors.push(phoneMessage(parsed.code));
  }

  // Shared password policy (blocklist, not the username or date of birth, and a
  // 10-character minimum without an email). Inert while the flag is off.
  let policyCode;
  if (errors.length === 0 && password) {
    const verdict = enforcePasswordPolicy({
      password,
      username: req.body.username,
      dateOfBirth: req.body.dateOfBirth,
      usernameOnly: usernameMode,
    });
    if (!verdict.ok) {
      policyCode = verdict.code;
      errors.push(verdict.message);
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({ ...(policyCode ? { code: policyCode } : {}), errors, message: errors[0] });
  }

  next();
};

const validateUserLogin = (req, res, next) => {
  const { password } = req.body;
  // `identifier` (preferred) is an email OR a username; `email` is kept as
  // an alias so an existing client payload still works unchanged — see
  // authController.login. Only shapes that LOOK like an attempted email
  // (contain "@") are held to the email regex; a plain username is validated
  // for real (charset, reserved words, …) server-side in authController, not
  // here — this layer is just "something non-empty was provided".
  const identifier = String(req.body.identifier || req.body.email || '').trim();
  const errors = [];

  if (!identifier) {
    errors.push('Please provide your email or username');
  } else if (identifier.includes('@') && !/^\S+@\S+\.\S+$/.test(identifier)) {
    errors.push('Please provide a valid email');
  }

  if (!password) {
    errors.push('Password is required');
  }

  if (errors.length > 0) {
    return res.status(400).json({ errors, message: errors[0] });
  }

  next();
};

const validateJobApplication = (req, res, next) => {
  const { coverLetter } = req.body;
  const errors = [];

  if (coverLetter !== undefined && coverLetter !== null) {
    const trimmed = coverLetter.trim();
    const length = trimmed.length;

    if (length > 1000) {
      errors.push(`Cover letter cannot exceed 1000 characters (currently ${length})`);
    }

    if (length > 0 && length < 10) {
      errors.push('Cover letter must be at least 10 characters');
    }

    const suspiciousPatterns = [
      /<script/i,
      /javascript:/i,
      /onerror\s*=/i,
      /onload\s*=/i,
      /<iframe/i,
      /<object/i,
      /<embed/i,
      /data:text\/html/i,
      /vbscript:/i,
      /expression\s*\(/i,
      /onclick\s*=/i,
      /onmouseover\s*=/i,
      /alert\s*\(/i,
      /eval\s*\(/i,
      /document\./i,
      /window\./i
    ];
    
    for (const pattern of suspiciousPatterns) {
      if (pattern.test(trimmed)) {
        errors.push('Cover letter contains suspicious or malicious content');
        break;
      }
    }
  }
  
  if (errors.length > 0) {
    return res.status(400).json({ errors, message: errors[0] });
  }
  
  next();
};

const validateMessage = (req, res, next) => {
  const { content, receiverId } = req.body;
  const errors = [];

  if (!content || content.trim().length === 0) {
    errors.push('Message content is required');
  }
  
  if (content && content.length > 2000) {
    errors.push('Message too long');
  }
  
  if (!receiverId || !/^[a-fA-F0-9]{24}$/.test(receiverId)) {
    errors.push('Invalid receiver ID');
  }
  
  if (errors.length > 0) {
    return res.status(400).json({ errors, message: errors[0] });
  }
  
  next();
};

// ============ JOB VALIDATIONS (UNIFIED) ============
const validateJobPosting = (req, res, next) => {
  const { title, description, location, jobType, requirements, salary, qualifications } = req.body;
  const errors = [];

  if (!title || title.length < 5 || title.length > 100) {
    errors.push('Title must be between 5 and 100 characters');
  }
  
  if (!description || description.length < 20 || description.length > 5000) {
    errors.push('Description must be between 20 and 5000 characters');
  }
  
  if (!location || location.length < 2 || location.length > 100) {
    errors.push('Location is required and must be between 2 and 100 characters');
  }
  
  // Shape-only check here (matches how `industry` below is handled in this
  // same function) — membership against the admin-maintainable SystemOption
  // catalog (item 11) is the model's job (JobVacancy.js's async validator),
  // which is the single authoritative, always-enforced check. Duplicating a
  // DB-backed membership check in this middleware would mean every route/
  // test exercising job posting needs a live DB or a SystemOption mock just
  // to pass request-shape validation, for no real safety gain.
  if (!jobType || typeof jobType !== 'string') {
    errors.push('Invalid job type');
  }

  if (salary && salary.length > 50) {
    errors.push('Salary format too long');
  }

  // --- NEW VALIDATIONS for filter fields ---
  // `industry` is an array of strings as of the multi-industry change; a
  // single string is still tolerated here (employerController normalizes
  // either shape before saving).
  if (req.body.industry !== undefined) {
    const industries = Array.isArray(req.body.industry) ? req.body.industry : [req.body.industry];
    if (!industries.every((v) => typeof v === 'string')) {
      errors.push('Industry must be a string or an array of strings');
    }
  }
  if (req.body.workNature !== undefined && !['remote','onsite','hybrid'].includes(req.body.workNature)) {
    errors.push('Invalid work nature');
  }
  if (req.body.salaryMin !== undefined && isNaN(Number(req.body.salaryMin))) {
    errors.push('Salary minimum must be a number');
  }
  if (req.body.salaryMax !== undefined && isNaN(Number(req.body.salaryMax))) {
    errors.push('Salary maximum must be a number');
  }

  // Validate qualifications if provided
  if (qualifications !== undefined) {
    if (!Array.isArray(qualifications)) {
      errors.push('Qualifications must be an array');
    } else {
      const allowedTypes = ["education", "experience", "skill", "certification", "license", "other"];
      qualifications.forEach((q, index) => {
        if (!q.type || !allowedTypes.includes(q.type)) {
          errors.push(`Qualification at index ${index}: invalid or missing type`);
        }
        if (!q.value || typeof q.value !== "string" || q.value.trim().length === 0) {
          errors.push(`Qualification at index ${index}: value is required`);
        }
      });
    }
  }
  
  if (errors.length > 0) {
    return res.status(400).json({ errors, message: errors[0] });
  }
  
  next();
};

// ============ QUALIFICATIONS VALIDATION (used separately) ============
const validateQualifications = (req, res, next) => {
  const { qualifications } = req.body;
  const errors = [];

  if (qualifications === undefined) {
    return next();
  }

  if (!Array.isArray(qualifications)) {
    return res.status(400).json({ 
      message: "Qualifications must be an array",
      field: "qualifications"
    });
  }

  const allowedTypes = ["education", "experience", "skill", "certification", "license", "other"];

  qualifications.forEach((q, index) => {
    if (!q.type) {
      errors.push(`Qualification at index ${index}: "type" is required`);
    } else if (!allowedTypes.includes(q.type)) {
      errors.push(`Qualification at index ${index}: invalid type "${q.type}" – allowed: ${allowedTypes.join(", ")}`);
    }

    if (!q.value || typeof q.value !== "string" || q.value.trim().length === 0) {
      errors.push(`Qualification at index ${index}: "value" is required and must be a non-empty string`);
    }

    if (q.value && q.value.trim().length > 500) {
      errors.push(`Qualification at index ${index}: "value" exceeds 500 characters`);
    }

    if (q.optional !== undefined && typeof q.optional !== "boolean") {
      errors.push(`Qualification at index ${index}: "optional" must be a boolean`);
    }

    if (q.order !== undefined && typeof q.order !== "number") {
      errors.push(`Qualification at index ${index}: "order" must be a number`);
    }
  });

  if (errors.length > 0) {
    return res.status(400).json({ 
      message: "Invalid qualifications",
      errors 
    });
  }

  next();
};

const validateAnnouncementPayload = (req, res, next) => {
  const { title, content, category, imageUrl, publishedAt, isActive, commentsEnabled } = req.body;
  const errors = [];

  if (title !== undefined) {
    if (typeof title !== "string" || title.trim().length < 5 || title.trim().length > 180) {
      errors.push("Title must be between 5 and 180 characters");
    }
  }

  if (content !== undefined) {
    if (typeof content !== "string" || content.trim().length < 20 || content.trim().length > 4000) {
      errors.push("Content must be between 20 and 4000 characters");
    }
  }

  if (category !== undefined) {
    const validCategories = ["general", "hiring", "training", "event", "advisory", "spes"];
    if (!validCategories.includes(category)) {
      errors.push("Invalid category");
    }
  }

  if (imageUrl !== undefined && imageUrl !== null && imageUrl !== "") {
    if (typeof imageUrl !== "string" || imageUrl.length > 1000) {
      errors.push("Image URL is invalid");
    }
  }

  if (publishedAt !== undefined && publishedAt !== null && publishedAt !== "") {
    const parsed = new Date(publishedAt);
    if (Number.isNaN(parsed.getTime())) {
      errors.push("Published date is invalid");
    }
  }

  // Multipart form submissions (image upload) send these as the strings
  // "true"/"false" rather than real booleans, so accept both shapes.
  const isBooleanish = (value) => typeof value === "boolean" || value === "true" || value === "false";

  if (isActive !== undefined && !isBooleanish(isActive)) {
    errors.push("isActive must be a boolean");
  }

  if (commentsEnabled !== undefined && !isBooleanish(commentsEnabled)) {
    errors.push("commentsEnabled must be a boolean");
  }

  const isCreate = req.method === "POST";
  if (isCreate) {
    if (title === undefined) errors.push("Title is required");
    if (content === undefined) errors.push("Content is required");
    if (category === undefined) errors.push("Category is required");
  }

  if (errors.length > 0) {
    return res.status(400).json({ errors, message: errors[0] });
  }

  return next();
};

module.exports = {
  sanitizeRequestBody,
  sanitizeQueryParams,
  validateUserUpdate,
  validatePasswordChange,
  validateMongoId,
  validateRequest,
  validateUserRegistration,
  validateUserLogin,
  validateJobPosting,
  validateJobApplication,
  validateMessage,
  validateQualifications,
  validateAnnouncementPayload,
};