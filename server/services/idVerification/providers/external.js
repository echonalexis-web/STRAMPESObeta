// Placeholder for an official or third-party identity verification service
// (for example PhilSys verification or an eKYC vendor). Nothing is called yet.
//
// To plug one in: implement verify() against that provider's documented API,
// return extra flags (strings) and, optionally, the provider's own reference,
// then enable it with ID_VERIFICATION_PROVIDER=<name>. Its result is still only
// advice for the PESO officer: services/idVerification never sets "verified".
// No endpoints are assumed here on purpose.

const isEnabled = () => Boolean(process.env.ID_VERIFICATION_PROVIDER);

// ({ user, idType, idNumber, files }) -> { flags: string[], reference?: string }
async function verify() {
  return { flags: [] };
}

module.exports = { name: "external", isEnabled, verify };
