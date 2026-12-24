const allowedTypes = ["WORKSHOP", "EVENT", "COURSE"];

const allowedStatuses = [
  "DRAFT",
  "PUBLISHED",
  "CANCELLED",
  "COMPLETED",
  "ARCHIVED",
];

const allowedSessionSelectionModes = ["ALL", "SINGLE", "MULTIPLE"];
const allowedLanguages = ["EN", "DE", "FA"];

const allowedSessionModes = ["ONLINE", "IN_PERSON", "HYBRID"];

function isValidUrl(value) {
  if (!value) {
    return true;
  }

  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

export function validateActivityId(req, res, next) {
  const { id } = req.params;

  if (!id || typeof id !== "string") {
    return res.status(400).json({
      success: false,
      message: "A valid activity ID is required.",
    });
  }

  next();
}

export function validateActivitySlug(req, res, next) {
  const { slug } = req.params;

  if (!slug || typeof slug !== "string") {
    return res.status(400).json({
      success: false,
      message: "A valid activity slug is required.",
    });
  }

  req.params.slug = slug.trim().toLowerCase();

  next();
}

export function validateCreateActivity(req, res, next) {
  const {
    type,
    status,
    slug,
    imageUrl,
    bannerUrl,
    isFree,
    price,
    currency,
    capacity,
    isFeatured,
    translations,
    categoryIds,
    instructors,
    sessions,
    sessionSelectionMode,
  } = req.body;

  if (!type || !allowedTypes.includes(type)) {
    return res.status(400).json({
      success: false,
      message: "Activity type must be WORKSHOP, EVENT, or COURSE.",
    });
  }

  if (status && !allowedStatuses.includes(status)) {
    return res.status(400).json({
      success: false,
      message: "The activity status is invalid.",
    });
  }

  if (!slug || typeof slug !== "string") {
    return res.status(400).json({
      success: false,
      message: "Activity slug is required.",
    });
  }

  const normalizedSlug = slug.trim().toLowerCase();

  const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  if (!slugPattern.test(normalizedSlug)) {
    return res.status(400).json({
      success: false,
      message: "Slug may contain lowercase letters, numbers, and hyphens only.",
    });
  }

  if (!isValidUrl(imageUrl)) {
    return res.status(400).json({
      success: false,
      message: "Image URL is invalid.",
    });
  }

  if (!isValidUrl(bannerUrl)) {
    return res.status(400).json({
      success: false,
      message: "Banner URL is invalid.",
    });
  }

  if (typeof isFree !== "boolean") {
    return res.status(400).json({
      success: false,
      message: "isFree must be true or false.",
    });
  }

  if (isFree) {
    if (price !== undefined && price !== null && Number(price) !== 0) {
      return res.status(400).json({
        success: false,
        message: "A free activity cannot have a positive price.",
      });
    }
  } else {
    if (price === undefined || price === null || Number(price) <= 0) {
      return res.status(400).json({
        success: false,
        message: "A paid activity must have a price greater than zero.",
      });
    }
  }

  if (
    capacity !== undefined &&
    capacity !== null &&
    (!Number.isInteger(Number(capacity)) || Number(capacity) <= 0)
  ) {
    return res.status(400).json({
      success: false,
      message: "Capacity must be a positive integer.",
    });
  }

  if (isFeatured !== undefined && typeof isFeatured !== "boolean") {
    return res.status(400).json({
      success: false,
      message: "isFeatured must be true or false.",
    });
  }

  if (
    sessionSelectionMode !== undefined &&
    !allowedSessionSelectionModes.includes(sessionSelectionMode)
  ) {
    return res.status(400).json({
      success: false,
      message: "sessionSelectionMode must be ALL, SINGLE, or MULTIPLE.",
    });
  }

  if (
    currency !== undefined &&
    (typeof currency !== "string" || currency.trim().length !== 3)
  ) {
    return res.status(400).json({
      success: false,
      message: "Currency must be a three-letter code such as EUR.",
    });
  }

  if (!Array.isArray(translations) || translations.length === 0) {
    return res.status(400).json({
      success: false,
      message: "At least one translation is required.",
    });
  }

  const seenLanguages = new Set();

  for (const translation of translations) {
    if (
      !translation.language ||
      !allowedLanguages.includes(translation.language)
    ) {
      return res.status(400).json({
        success: false,
        message: "Translation language must be EN, DE, or FA.",
      });
    }

    if (seenLanguages.has(translation.language)) {
      return res.status(400).json({
        success: false,
        message: "Each language can appear only once in translations.",
      });
    }

    seenLanguages.add(translation.language);

    if (
      !translation.title ||
      typeof translation.title !== "string" ||
      translation.title.trim().length < 2
    ) {
      return res.status(400).json({
        success: false,
        message: "Each translation must contain a valid title.",
      });
    }
  }

  if (categoryIds !== undefined && !Array.isArray(categoryIds)) {
    return res.status(400).json({
      success: false,
      message: "categoryIds must be an array.",
    });
  }

  if (instructors !== undefined && !Array.isArray(instructors)) {
    return res.status(400).json({
      success: false,
      message: "instructors must be an array.",
    });
  }

  if (sessions !== undefined && !Array.isArray(sessions)) {
    return res.status(400).json({
      success: false,
      message: "sessions must be an array.",
    });
  }

  for (const session of sessions || []) {
    if (!session.startAt || !session.endAt) {
      return res.status(400).json({
        success: false,
        message: "Every session must contain startAt and endAt.",
      });
    }

    const startAt = new Date(session.startAt);
    const endAt = new Date(session.endAt);

    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      return res.status(400).json({
        success: false,
        message: "Session dates are invalid.",
      });
    }

    if (endAt <= startAt) {
      return res.status(400).json({
        success: false,
        message: "Session end time must be after its start time.",
      });
    }

    if (session.mode && !allowedSessionModes.includes(session.mode)) {
      return res.status(400).json({
        success: false,
        message: "Session mode must be ONLINE, IN_PERSON, or HYBRID.",
      });
    }

    if (session.onlineUrl && !isValidUrl(session.onlineUrl)) {
      return res.status(400).json({
        success: false,
        message: "Session online URL is invalid.",
      });
    }
  }

  req.body.slug = normalizedSlug;
  req.body.currency = currency?.trim().toUpperCase() || "EUR";

  next();
}

function validInstant(value) {
  // Reject local times without an offset and impossible dates (e.g. Feb 30).
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(
      value,
    ) ||
    !Number.isFinite(Date.parse(value))
  )
    return false;

  const day = value.slice(0, 10);
  return new Date(day).toISOString().slice(0, 10) === day;
}

function checkActivityContent({ translations, sessions }) {
  if (translations !== undefined) {
    if (!Array.isArray(translations) || !translations.length) {
      return "Provide a non-empty translations array or omit it.";
    }
    const seen = new Set();
    for (const t of translations) {
      if (!allowedLanguages.includes(t?.language) || seen.has(t.language)) {
        return "Each translation must have a unique EN, DE or FA language.";
      }
      seen.add(t.language);
      if (typeof t.title !== "string" || t.title.trim().length < 2) {
        return "Each translation needs a valid title.";
      }
      if (
        [t.summary, t.description].some(
          (v) => v != null && typeof v !== "string",
        )
      ) {
        return "Summary and description must be strings or null.";
      }
    }
  }

  if (sessions === undefined) return;
  if (!Array.isArray(sessions) || !sessions.length) {
    return "Provide a non-empty sessions array or omit it.";
  }
  const ids = new Set();
  const starts = new Set();
  for (const s of sessions) {
    if (
      !validInstant(s?.startAt) ||
      !validInstant(s.endAt) ||
      Date.parse(s.endAt) <= Date.parse(s.startAt)
    ) {
      return "Use valid ISO dates with offsets. endAt must be after startAt.";
    }
    if (starts.has(Date.parse(s.startAt)))
      return "Duplicate session start time.";
    starts.add(Date.parse(s.startAt));
    if (s.id !== undefined) {
      if (typeof s.id !== "string" || !s.id.trim() || ids.has(s.id)) {
        return "Session IDs must be unique non-empty strings.";
      }
      ids.add(s.id);
    }
    if (s.title != null && typeof s.title !== "string")
      return "Invalid session title.";
    if (
      s.capacity != null &&
      (!Number.isInteger(s.capacity) ||
        s.capacity <= 0 ||
        s.capacity > 2147483647)
    )
      return "Invalid session capacity.";
    if (s.mode !== undefined && !allowedSessionModes.includes(s.mode)) {
      return "Invalid session mode.";
    }
    if (s.timezone !== undefined) {
      if (typeof s.timezone !== "string") return "Invalid session timezone.";
      try {
        new Intl.DateTimeFormat("en", { timeZone: s.timezone });
      } catch {
        return "Invalid session timezone.";
      }
    }
    if (
      s.locationId != null &&
      (typeof s.locationId !== "string" || !s.locationId.trim())
    ) {
      return "Invalid session location ID.";
    }
    if (
      s.onlineUrl != null &&
      (typeof s.onlineUrl !== "string" ||
        !/^https?:\/\//i.test(s.onlineUrl) ||
        !isValidUrl(s.onlineUrl))
    ) {
      return "Invalid session URL.";
    }
  }
  if (ids.size && ids.size !== sessions.length) {
    return "Provide IDs for all sessions or for none.";
  }
}

export function validateUpdateActivity(req, res, next) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res
      .status(400)
      .json({ success: false, message: "Expected one activity object." });
  }
  const message = checkActivityContent(req.body);
  if (message) return res.status(400).json({ success: false, message });

  const {
    type,
    status,
    slug,
    imageUrl,
    bannerUrl,
    isFree,
    price,
    currency,
    capacity,
    isFeatured,
    sessionSelectionMode,
  } = req.body;

  if (type !== undefined && !allowedTypes.includes(type)) {
    return res.status(400).json({
      success: false,
      message: "The activity type is invalid.",
    });
  }

  if (status !== undefined && !allowedStatuses.includes(status)) {
    return res.status(400).json({
      success: false,
      message: "The activity status is invalid.",
    });
  }

  if (slug !== undefined) {
    if (typeof slug !== "string") {
      return res.status(400).json({ success: false, message: "Invalid slug." });
    }
    const normalizedSlug = slug.trim().toLowerCase();
    const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

    if (!slugPattern.test(normalizedSlug)) {
      return res.status(400).json({
        success: false,
        message: "The activity slug is invalid.",
      });
    }

    req.body.slug = normalizedSlug;
  }

  if (!isValidUrl(imageUrl)) {
    return res.status(400).json({
      success: false,
      message: "Image URL is invalid.",
    });
  }

  if (!isValidUrl(bannerUrl)) {
    return res.status(400).json({
      success: false,
      message: "Banner URL is invalid.",
    });
  }

  if (isFree !== undefined && typeof isFree !== "boolean") {
    return res.status(400).json({
      success: false,
      message: "isFree must be true or false.",
    });
  }

  if (price !== undefined && price !== null && Number(price) < 0) {
    return res.status(400).json({
      success: false,
      message: "Price cannot be negative.",
    });
  }

  if (
    capacity !== undefined &&
    capacity !== null &&
    (!Number.isInteger(Number(capacity)) || Number(capacity) <= 0)
  ) {
    return res.status(400).json({
      success: false,
      message: "Capacity must be a positive integer.",
    });
  }

  if (isFeatured !== undefined && typeof isFeatured !== "boolean") {
    return res.status(400).json({
      success: false,
      message: "isFeatured must be true or false.",
    });
  }

  if (
    sessionSelectionMode !== undefined &&
    !allowedSessionSelectionModes.includes(sessionSelectionMode)
  ) {
    return res.status(400).json({
      success: false,
      message: "sessionSelectionMode must be ALL, SINGLE, or MULTIPLE.",
    });
  }

  if (currency !== undefined) {
    if (typeof currency !== "string" || currency.trim().length !== 3) {
      return res.status(400).json({
        success: false,
        message: "Currency must be a three-letter code such as EUR.",
      });
    }

    req.body.currency = currency.trim().toUpperCase();
  }

  next();
}

export function validateActivityStatus(req, res, next) {
  const { status } = req.body;

  if (!status || !allowedStatuses.includes(status)) {
    return res.status(400).json({
      success: false,
      message: "A valid activity status is required.",
    });
  }

  next();
}
