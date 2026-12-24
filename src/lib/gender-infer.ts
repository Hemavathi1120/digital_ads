export type MemberGender = "female" | "male";

const FEMALE_NAMES = new Set([
  "hitha", "lithika", "priya", "ananya", "divya", "kavya", "sneha", "meera",
  "pooja", "riya", "aisha", "neha", "shreya", "swathi", "swati", "bhavana",
  "deepika", "keerti", "keerthi", "nisha", "rakshita", "sanjana", "tanvi",
  "vaishnavi", "vidya", "lakshmi", "laxmi", "haritha", "sravani", "sruthi",
  "shruthi", "ramya", "kavitha", "sunitha", "anitha", "geetha", "seetha",
  "sita", "radha", "padma", "uma", "rekha", "rani", "aparna", "archana",
  "sindhu", "spandana", "varsha", "navya", "bhargavi", "pranavi", "sahithi",
  "meghana", "nandini", "lasya", "moksha", "mahitha", "tejaswi", "niharika",
  "nikitha", "nikita", "pavani", "roopa", "usha", "jyothi", "devi", "shilpa",
  "bindu", "lavanya", "chaitra", "monica", "harika", "mounika", "kalyani",
  "sarah", "sara", "emily", "olivia", "sophia", "christine", "emma", "hannah",
  "mia", "claire", "jessica", "rachel", "chloe", "grace", "anna", "maria",
  "laura", "elena", "julia", "sophie", "isabella", "charlotte", "amanda",
  "victoria", "nina", "maya", "tara", "diya", "ira", "kiara", "anika", "zoya",
]);

const MALE_NAMES = new Set([
  "srinivas", "srinu", "srinivasulu", "saidh", "sai", "rahul", "arjun",
  "karthik", "kartik", "vikram", "rohit", "aditya", "ravi", "kiran",
  "harish", "mahesh", "rajesh", "suresh", "ramesh", "ganesh", "naresh",
  "nithin", "nitin", "nikhil", "varun", "vijay", "ajay", "akash", "abhishek",
  "pradeep", "naveen", "teja", "venu", "tarun", "ashok", "manoj", "deepak",
  "vinay", "vivek", "siddharth", "pranav", "rohan", "aryan", "shiva", "ram",
  "krishna", "kalyan", "charan", "pavan", "pawan", "satish", "chandu",
  "chaitanya", "lokesh", "vamshi", "vamsi", "raghav", "madhav", "bharath",
  "santhosh", "santosh", "praveen", "subhash", "anil", "sunil", "venkat",
  "venkatesh", "srikanth", "manohar", "kishore", "gopi", "balaji", "mohan",
  "john", "james", "david", "alex", "daniel", "michael", "kevin", "ryan",
  "mark", "chris", "christopher", "matthew", "andrew", "joshua", "ethan",
  "noah", "liam", "william", "benjamin", "lucas", "henry", "leo", "max",
]);

function checkToken(token: string): MemberGender | null {
  const clean = token.toLowerCase().replace(/[^a-z]/g, "");
  if (clean.length < 2) return null;
  if (FEMALE_NAMES.has(clean)) return "female";
  if (MALE_NAMES.has(clean)) return "male";

  // Prefix checks for concatenated email usernames like "hithavalluri" or "srinivasvalluri"
  for (const name of FEMALE_NAMES) {
    if (name.length >= 4 && clean.startsWith(name)) return "female";
  }
  for (const name of MALE_NAMES) {
    if (name.length >= 4 && clean.startsWith(name)) return "male";
  }

  return null;
}

function inferBySuffix(token: string): MemberGender | null {
  const clean = token.toLowerCase().replace(/[^a-z]/g, "");
  if (clean.length < 4) return null;

  if (
    /(?:ika|ita|itha|isha|ini|priya|lakshmi|laxmi|devi|vani|sree|shree|shri|mathi|vati|latha|lata|maya|anya|shya|ntha|thri)$/.test(
      clean
    )
  ) {
    return "female";
  }
  if (
    /(?:vas|raj|nath|esh|ish|dev|kumar|prasad|endra|indra|deep|jeet|jit|pal|veer|vir|man|son|ton)$/.test(
      clean
    )
  ) {
    return "male";
  }
  // Common Indian/Latin ending vowel cues when not matched above
  if (clean.endsWith("a") || clean.endsWith("ee") || clean.endsWith("ie")) {
    return "female";
  }
  return null;
}

export function inferMemberGender(
  fullName: string,
  email?: string | null
): MemberGender {
  const nameTokens = fullName
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);

  for (const token of nameTokens) {
    const exact = checkToken(token);
    if (exact) return exact;
  }

  const emailLocal = (email ?? "").split("@")[0] ?? "";
  if (emailLocal) {
    const emailTokens = emailLocal.split(/[._+-]+/).filter(Boolean);
    for (const token of emailTokens) {
      const exact = checkToken(token);
      if (exact) return exact;
    }
  }

  // First-name morphological inference
  if (nameTokens[0] && !/^(art|director|team|member|admin|user|guest)$/i.test(nameTokens[0])) {
    const bySuffix = inferBySuffix(nameTokens[0]);
    if (bySuffix) return bySuffix;
  }

  if (emailLocal && !/^(director|admin|team|member|support|info)$/i.test(emailLocal)) {
    const bySuffix = inferBySuffix(emailLocal);
    if (bySuffix) return bySuffix;
  }

  // Default silhouette matches the editorial female studio template when name is role-only (e.g. "Art Director")
  return "female";
}
