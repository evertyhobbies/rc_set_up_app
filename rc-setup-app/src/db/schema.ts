import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  pgEnum,
  real,
  boolean,
  primaryKey,
  date,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// Field data type — how the value is entered/rendered
export const fieldTypeEnum = pgEnum("field_type", [
  "number",
  "text",
  "select",
  "computed",
  "checkbox", // single on/off box from an imported PDF sheet
]);

// Which part of the car a field belongs to. Drives both layout (where it
// renders) and storage (whether a value needs a corner tag).
export const fieldScopeEnum = pgEnum("field_scope", [
  "car", // one value for the whole car, e.g. total race weight
  "axle_front", // one value, front axle only, e.g. steering lock
  "axle_rear", // one value, rear axle only, e.g. diff type
  "corner", // one value per corner (FL/FR/RL/RR), e.g. ride height
]);

export const fieldTierEnum = pgEnum("field_tier", ["main", "detail"]);

// FL/FR/RL/RR are wheels; L/R are the left and right sides between them (custom sheets' Middle area)
export const cornerEnum = pgEnum("corner", ["FL", "FR", "RL", "RR", "L", "R"]);

export const setupKindEnum = pgEnum("setup_kind", ["base", "race"]);

// A manufacturer + model + class, e.g. Xray / X4 '22 / Touring.
// `constants` holds model-level values a formula might reference —
// e.g. { "internal_ratio": 1.9 } for the X4 family's drivetrain calc.
// ---------------------------------------------------------------------------
// Racers using the app. role "admin" manages the system catalog (car types,
// manufacturers, models, sheets, transponder brands); everyone owns their own data.
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email"),
  name: text("name"),
  image: text("image"),
  role: text("role").notNull().default("racer"), // "admin" | "racer" | "disabled"
  prefs: jsonb("prefs").notNull().default({}), // display: { theme: "dark" | "light", accent } (lib/theme.ts)
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Invite-only sign-in: a Google account must be on this list (or already a racer)
export const invites = pgTable("invites", {
  email: text("email").primaryKey(), // stored lower-case
  invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
  note: text("note"),
  acceptedAt: timestamp("accepted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const carModels = pgTable("car_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  manufacturer: text("manufacturer").notNull(),
  name: text("name").notNull(), // "X4 '22"
  carClass: text("car_class").notNull(), // "Touring", "Nascar", "F1", "Buggy"
  constants: jsonb("constants").notNull().default({}),
  // Split out for the Create New wizard (type → manufacturer → scale → model → year).
  modelName: text("model_name"), // "X4"
  year: integer("year"), // 2022
  scale: text("scale"), // "1/10"
  // Manufacturer's download page for this model/year (setup sheets, manuals, parts lists)
  downloadsUrl: text("downloads_url"),
  // NULL = system catalog; set = a racer's private addition
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }),
  // A racer's own chassis suggested for the shared catalog, waiting for an admin; the admin's note if declined
  submittedAt: timestamp("submitted_at"),
  reviewNote: text("review_note"),
  // car_models.drawing_id (migration 0039: the Summary drawing from the library) is read and written with raw SQL
  // in lib/drawing and drawingActions, so pages that load a chassis don't depend on that migration having run
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A versioned field definition for a car model. Versioned so editing a
// template later doesn't rewrite the meaning of setups already logged
// against an earlier version.
export const setupTemplates = pgTable("setup_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  carModelId: uuid("car_model_id")
    .notNull()
    .references(() => carModels.id),
  version: integer("version").notNull().default(1),
  name: text("name").notNull(), // "Xray X4 '22 — standard"
  // Set once a manufacturer's editable PDF sheet has been imported.
  sheetName: text("sheet_name"),
  sheetFilename: text("sheet_filename"),
  // A sheet built in the app (fields placed around the model's drawing) instead of a PDF
  custom: boolean("custom").notNull().default(false),
  // Gearing block on the Summary (lib/gearing): the fields for pinion, spur and internal ratio; null = not shown
  gearing: jsonb("gearing"),
  // Electronics / Tires / Body blocks on the Summary (lib/summaryBlocks): { block: { fieldKey: fieldId } }
  blocks: jsonb("blocks"),
  // Set on a racer's own sheet (uploaded from a garage car): only they see and use it
  ownerId: uuid("owner_id"),
  // A racer's own version of the chassis's layout: their cars on that chassis use it
  personal: boolean("personal").notNull().default(false),
  basedOn: uuid("based_on"), // the default it was copied from
  basedOnHash: text("based_on_hash"), // that default's layout fingerprint at copy time (lib/layouts)
  retiredAt: timestamp("retired_at"), // set when the racer went back to the default
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Ordered groups within a template — Front, Rear, Transmission,
// Corner weight, Electronics, Tires, Misc, etc.
export const templateSections = pgTable("template_sections", {
  id: uuid("id").primaryKey().defaultRandom(),
  templateId: uuid("template_id")
    .notNull()
    .references(() => setupTemplates.id),
  key: text("key").notNull(), // "transmission", "corner_weight"
  label: text("label").notNull(), // "Transmission"
  sortOrder: integer("sort_order").notNull().default(0),
  // Set on sections the AI built from an imported sheet: "ai". The crop is the
  // part of the sheet page (0..1 fractions) shown as this section's drawing.
  source: text("source"),
  cropPage: integer("crop_page"),
  cropX: real("crop_x"),
  cropY: real("crop_y"),
  cropW: real("crop_w"),
  cropH: real("crop_h"),
});

// A single field: what it's called, how it's entered, where it lives on
// the car, and whether it's a main-tier or detail-tier field.
// `formula` is only set when type = "computed" — a small expression
// referencing other field keys in this template (see lib/compute.ts).
export const templateFields = pgTable("template_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  sectionId: uuid("section_id")
    .notNull()
    .references(() => templateSections.id),
  key: text("key").notNull(), // "ride_height", "final_drive_ratio"
  label: text("label").notNull(),
  unit: text("unit"), // "mm", "g", "cst", null for unitless/select
  type: fieldTypeEnum("type").notNull().default("number"),
  scope: fieldScopeEnum("scope").notNull().default("car"),
  tier: fieldTierEnum("tier").notNull().default("main"),
  options: jsonb("options"), // for type = "select", e.g. diff type choices
  side: text("side"), // custom sheets, wheel/middle areas: "left" | "right" (null = both sides)
  formula: text("formula"), // for type = "computed"
  sortOrder: integer("sort_order").notNull().default(0),
});

// A physical car Tyler owns, tied to the template it's built to.
export const cars = pgTable("cars", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  templateId: uuid("template_id")
    .notNull()
    .references(() => setupTemplates.id),
  nickname: text("nickname").notNull(), // "Blue X4"
  // Which top-down icon to show on the setup page. One of:
  // "sports" | "porsche" | "f1" | "nascar" | "buggy" | "truck"
  bodyStyle: text("body_style").notNull().default("sports"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A full set of values for a car — either the standing "base" setup, or
// a "race" snapshot copied from base and tied to an event.
export const setups = pgTable("setups", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // Legacy per-car setups use car_id. Model/year setups (master + versions) use car_model_id.
  carId: uuid("car_id").references(() => cars.id),
  carModelId: uuid("car_model_id").references(() => carModels.id),
  // The garage car this master/version belongs to (its chassis is carModelId)
  garageCarId: uuid("garage_car_id").references((): AnyPgColumn => garageCars.id, { onDelete: "cascade" }),
  isMaster: boolean("is_master").notNull().default(false),
  versionNo: integer("version_no"), // 1, 2, 3… for saved versions; null for the master
  kind: setupKindEnum("kind").notNull().default("base"),
  name: text("name").notNull(), // "Base" or "HTO — Sept club race"
  track: text("track"),
  eventDate: timestamp("event_date"),
  qualPosition: text("qual_position"),
  finalPosition: text("final_position"),
  bestLapTime: text("best_lap_time"),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// The actual entered values. `corner` is only set for scope = "corner"
// fields — one row per corner in that case, one row total otherwise.
export const setupValues = pgTable("setup_values", {
  id: uuid("id").primaryKey().defaultRandom(),
  setupId: uuid("setup_id")
    .notNull()
    .references(() => setups.id),
  fieldId: uuid("field_id")
    .notNull()
    .references(() => templateFields.id),
  corner: cornerEnum("corner"),
  value: text("value"), // stored as text, parsed per field.type on read
});

// ---------------------------------------------------------------------------
// Lookup lists for the Create New wizard. car_models keeps its text columns;
// these just supply the choices (and grow via "+ Add new").
export const carTypes = pgTable("car_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(), // matches car_models.car_class; unique per owner
  sortOrder: integer("sort_order").notNull().default(100),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }),
});

export const manufacturers = pgTable("manufacturers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(), // matches car_models.manufacturer; unique per owner
  website: text("website"),
  sortOrder: integer("sort_order").notNull().default(100),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }),
});

export const scales = pgTable("scales", {
  id: uuid("id").primaryKey().defaultRandom(),
  label: text("label").notNull(), // matches car_models.scale; unique per owner
  sortOrder: integer("sort_order").notNull().default(100),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }),
});

// ---------------------------------------------------------------------------
// Imported PDF setup sheet. Each page is stored as a rendered image (the
// sheet artwork without form fields); each PDF form field becomes a widget
// positioned on that image. Widgets point at a template_field (+ corner), so
// the sheet view and the summary view read and write the same setup_values.
export const sheetPages = pgTable(
  "sheet_pages",
  {
    templateId: uuid("template_id")
      .notNull()
      .references(() => setupTemplates.id, { onDelete: "cascade" }),
    pageIndex: integer("page_index").notNull(),
    width: real("width").notNull(), // PDF points
    height: real("height").notNull(),
    mime: text("mime"),
    imageB64: text("image_b64"),
  },
  (t) => [primaryKey({ columns: [t.templateId, t.pageIndex] })]
);

export const sheetWidgets = pgTable("sheet_widgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  templateId: uuid("template_id")
    .notNull()
    .references(() => setupTemplates.id, { onDelete: "cascade" }),
  pageIndex: integer("page_index").notNull(),
  pdfField: text("pdf_field").notNull(), // the PDF's own field name
  kind: text("kind").notNull(), // text | checkbox | radio | choice
  exportValue: text("export_value"), // value a checkbox/radio sets when on
  options: jsonb("options"), // choice options
  // Position as a 0..1 fraction of the page, top-left origin
  x: real("x").notNull(),
  y: real("y").notNull(),
  w: real("w").notNull(),
  h: real("h").notNull(),
  fontSize: real("font_size"),
  multiline: boolean("multiline").notNull().default(false),
  align: integer("align").notNull().default(0),
  // Where this widget's value lives
  fieldId: uuid("field_id").references(() => templateFields.id, { onDelete: "set null" }),
  corner: cornerEnum("corner"),
  // For a corner-scoped field: one box on the sheet that covers a whole axle
  // ("front" → FL + FR, "rear" → RL + RR)
  axle: text("axle"),
  // Display info from the AI build: which section card it sits in, how it reads
  sectionId: uuid("section_id").references(() => templateSections.id, { onDelete: "set null" }),
  label: text("label"),
  unit: text("unit"),
  choiceLabel: text("choice_label"), // e.g. "4°" for one box of a caster picker
  sortOrder: integer("sort_order"),
});

// ---------------------------------------------------------------------------
// Reference files per model/year (manual, parts list, exploded view…), stored in Vercel Blob (private)
export const modelFiles = pgTable("model_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  carModelId: uuid("car_model_id")
    .notNull()
    .references(() => carModels.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // manual | parts_list | exploded_view | other
  title: text("title").notNull(),
  filename: text("filename"), // null for a link-only entry
  pathname: text("pathname"), // Blob pathname; null for a link-only entry
  url: text("url"), // a link to the file or the maker's page (with or without an upload)
  // approved = everyone who sees the chassis; private = only the racer who added it (submittedBy);
  // pending = that racer suggested it for everyone and it waits for an admin
  status: text("status").notNull().default("approved"),
  submittedBy: uuid("submitted_by"), // the racer who added it (null = added by an admin/owner)
  reviewNote: text("review_note"), // the admin's note when they declined it
  contentType: text("content_type"),
  size: integer("size"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Where sheet values appear on the Summary drawing
export const summarySlots = pgTable("summary_slots", {
  id: uuid("id").primaryKey().defaultRandom(),
  templateId: uuid("template_id")
    .notNull()
    .references(() => setupTemplates.id, { onDelete: "cascade" }),
  zone: text("zone").notNull(), // front | rear | FL | FR | RL | RR | center
  pdfField: text("pdf_field").notNull(), // the sheet box shown
  label: text("label").notNull(),
  unit: text("unit"),
  sortOrder: integer("sort_order").notNull().default(0),
});

// ---------------------------------------------------------------------------
// Racer Dashboard: which LiveRC track/event to follow, and timer settings (one row per racer)
export const racerSettings = pgTable("racer_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  trackSlug: text("track_slug"), // "dollarhobbyz" → dollarhobbyz.liverc.com
  trackName: text("track_name"),
  eventId: text("event_id"),
  eventName: text("event_name"),
  eventDate: text("event_date"), // YYYY-MM-DD
  turnaroundSec: integer("turnaround_sec").notNull().default(90),
  alertMin: integer("alert_min").notNull().default(10),
  tireSauceMin: integer("tire_sauce_min"),
  // Dashboard insights: days joined into one view (YYYY-MM-DD); null = the event's day
  joinFrom: text("join_from"),
  joinTo: text("join_to"),
  joinDays: text("join_days"), // exact days joined, "2026-12-03,2026-12-05" (wins over join_from/to)
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Transponder manufacturers (lookup). Built-in list plus the racer's own additions.
export const transponderBrands = pgTable("transponder_brands", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  system: text("system"), // timing system it works with
  notes: text("notes"),
  builtin: boolean("builtin").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(100),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }), // NULL = system list
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// The racer's transponders, each with their own label for the class/car it's in
export const transponders = pgTable("transponders", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  number: text("number").notNull(),
  brandId: uuid("brand_id").references(() => transponderBrands.id, { onDelete: "set null" }),
  classLabel: text("class_label"), // the racer's alias for it, e.g. "25.5 TC"
  carModelId: uuid("car_model_id").references(() => carModels.id, { onDelete: "set null" }),
  garageCarId: uuid("garage_car_id").references((): AnyPgColumn => garageCars.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Practice history (for the Analysis tab), synced from LiveRC practice pages

export const practiceMonths = pgTable(
  "practice_months",
  {
    trackSlug: text("track_slug").notNull(),
    month: text("month").notNull(), // "2026-12"
    complete: boolean("complete").notNull().default(false), // past months don't change
    fetchedAt: timestamp("fetched_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.trackSlug, t.month], name: "practice_months_pk" })],
);

export const practiceDays = pgTable(
  "practice_days",
  {
    trackSlug: text("track_slug").notNull(),
    date: text("date").notNull(), // "2026-12-05"
    sessions: integer("sessions").notNull().default(0),
    scannedAt: timestamp("scanned_at"),
    complete: boolean("complete").notNull().default(false), // scanned after the day was over
    // Fastest lap per class that day: { "Stock Touring Car (25.5)": { fast: "7.291", driver: "…" } }
    classBest: jsonb("class_best").notNull().default({}),
    scannedTx: text("scanned_tx").notNull().default(""), // sorted, comma-joined transponders the scan looked for
    // Each class's drivers that day: { "Stock Touring Car (25.5)": [{ driver, fast, avg, runs }] } (null = not scanned for it yet)
    classField: jsonb("class_field"),
  },
  (t) => [primaryKey({ columns: [t.trackSlug, t.date], name: "practice_days_pk" })],
);

export const practiceSessions = pgTable("practice_sessions", {
  id: text("id").primaryKey(), // LiveRC session id
  trackSlug: text("track_slug").notNull(),
  transponder: text("transponder").notNull(),
  date: text("date").notNull(),
  at: text("at"), // local wall clock "YYYY-MM-DDTHH:MM:SS"
  driver: text("driver"),
  className: text("class_name"),
  laps: integer("laps").notNull().default(0),
  length: text("length"),
  fast: text("fast"),
  avg: text("avg"),
  // "race" rows are race-event heats/mains (id "r…"), kept so setup/prep/feedback can attach to them
  kind: text("kind").notNull().default("practice"),
  eventId: text("event_id"),
  seq: integer("seq"), // running order within the event
  label: text("label"), // e.g. "Q2 · R5"
  detail: jsonb("detail"), // PracticeDetail: stats + every lap
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Which setup a racer ran in a practice session (personal; sessions are shared LiveRC data)
export const practicePins = pgTable(
  "practice_pins",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => practiceSessions.id, { onDelete: "cascade" }),
    setupId: uuid("setup_id")
      .notNull()
      .references(() => setups.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sessionId], name: "practice_pins_pk" })],
);

// ---------------------------------------------------------------------------
// Old My Parts table, folded into catalog_parts by migration 0035 (racers' entries are owner_id rows there).
// No longer read; kept until it's safe to drop.
export const parts = pgTable("parts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  category: text("category").notNull(), // see lib/partKinds
  brand: text("brand"),
  name: text("name").notNull(),
  details: jsonb("details").notNull().default({}), // category-specific fields (wind, compound, insert…)
  qty: integer("qty").notNull().default(1),
  carModelId: uuid("car_model_id").references(() => carModels.id, { onDelete: "set null" }),
  garageCarId: uuid("garage_car_id").references((): AnyPgColumn => garageCars.id, { onDelete: "set null" }),
  retired: boolean("retired").notNull().default(false),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// A model's own top-down drawing for the Summary view (background already removed in the browser)
// Summary drawings the admin maintains (App Setup → Summary drawings); a chassis picks one with carModels.drawingId
export const summaryDrawings = pgTable("summary_drawings", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  image: text("image").notNull(), // base64
  contentType: text("content_type").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  style: text("style").notNull().default("line"), // line (themed outline) | original (colours kept)
  frontAxle: real("front_axle").notNull().default(0.23), // 0–1 down the image
  rearAxle: real("rear_axle").notNull().default(0.8),
  sourceModelId: uuid("source_model_id").unique(), // the chassis it was first uploaded to (migration 0039)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Old one-drawing-per-chassis store, copied into summaryDrawings by migration 0039; no longer read
export const modelDrawings = pgTable("model_drawings", {
  carModelId: uuid("car_model_id")
    .primaryKey()
    .references(() => carModels.id, { onDelete: "cascade" }),
  image: text("image").notNull(), // base64
  contentType: text("content_type").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  style: text("style").notNull().default("line"), // line (themed outline) | original (colours kept)
  frontAxle: real("front_axle").notNull().default(0.23), // 0–1 down the image
  rearAxle: real("rear_axle").notNull().default(0.8),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Tire prep for a practice run (tires, sauce lanes, sidewall glue, soak, warmers): see lib/prep.ts
export const practicePreps = pgTable(
  "practice_preps",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => practiceSessions.id, { onDelete: "cascade" }),
    data: jsonb("data").notNull().default({}),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sessionId], name: "practice_preps_pk" })],
);

// How a practice run felt (rating, notes, handling balance): see lib/feedback.ts
export const practiceFeedback = pgTable(
  "practice_feedback",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => practiceSessions.id, { onDelete: "cascade" }),
    data: jsonb("data").notNull().default({}),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sessionId], name: "practice_feedback_pk" })],
);

// Logbook: a saved, frozen copy of a race event or practice day (results, car, setup, prep, feedback per run),
// so it stays intact after transponders move to other cars or the dashboard follows another event.
export const logbookEvents = pgTable("logbook_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // race | practice
  trackSlug: text("track_slug").notNull(),
  trackName: text("track_name"),
  eventId: text("event_id"), // LiveRC event id (race)
  name: text("name").notNull(),
  date: text("date").notNull(), // YYYY-MM-DD
  notes: text("notes"),
  summary: jsonb("summary").notNull().default({}),
  savedAt: timestamp("saved_at").notNull().defaultNow(),
});

export const logbookRuns = pgTable("logbook_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  logbookEventId: uuid("logbook_event_id")
    .notNull()
    .references(() => logbookEvents.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull(),
  transponder: text("transponder"),
  carModelId: uuid("car_model_id").references(() => carModels.id, { onDelete: "set null" }),
  garageCarId: uuid("garage_car_id").references((): AnyPgColumn => garageCars.id, { onDelete: "set null" }),
  carLabel: text("car_label"),
  className: text("class_name"),
  label: text("label"),
  at: text("at"),
  seq: integer("seq"),
  result: jsonb("result").notNull().default({}),
  setupId: uuid("setup_id").references(() => setups.id, { onDelete: "set null" }),
  setupLabel: text("setup_label"),
  setupPinned: boolean("setup_pinned").notNull().default(false),
  prep: jsonb("prep"),
  feedback: jsonb("feedback"),
});

// Your own name and notes for a car you run (catalog models are shared; this is per racer)
export const carNicknames = pgTable(
  "car_nicknames",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    carModelId: uuid("car_model_id")
      .notNull()
      .references(() => carModels.id, { onDelete: "cascade" }),
    nickname: text("nickname"),
    notes: text("notes"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.carModelId], name: "car_nicknames_pk" })],
);

// Which car a transponder was in, from a date on (chips move between cars). Runs use the car on their date.
export const transponderCars = pgTable(
  "transponder_cars",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    transponderId: uuid("transponder_id")
      .notNull()
      .references(() => transponders.id, { onDelete: "cascade" }),
    carModelId: uuid("car_model_id").references(() => carModels.id, { onDelete: "set null" }),
    garageCarId: uuid("garage_car_id").references((): AnyPgColumn => garageCars.id, { onDelete: "set null" }),
    fromDate: date("from_date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("transponder_cars_tx_date").on(t.transponderId, t.fromDate)],
);

// A racer's car: a name/class on a catalog chassis. Several cars can share a chassis (25.5 TC and 25.5 Porsche
// on the X4 '26); each has its own master setup and versions.
export const garageCars = pgTable("garage_cars", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  chassisModelId: uuid("chassis_model_id")
    .notNull()
    .references(() => carModels.id),
  name: text("name").notNull(), // "25.5 TC"
  carClass: text("car_class"), // "25.5 Touring"
  body: text("body"), // "Porsche 911 GT3"
  notes: text("notes"),
  motorPartId: uuid("motor_part_id").references((): AnyPgColumn => parts.id, { onDelete: "set null" }),
  escPartId: uuid("esc_part_id").references((): AnyPgColumn => parts.id, { onDelete: "set null" }),
  // Motor and ESC from the parts catalog (everyone's + the racer's own). The *_part_id columns above are the old
  // My Parts links, kept only so migration 0035 could carry them over.
  motorId: uuid("motor_catalog_id").references((): AnyPgColumn => catalogParts.id, { onDelete: "set null" }),
  escId: uuid("esc_catalog_id").references((): AnyPgColumn => catalogParts.id, { onDelete: "set null" }),
  // The sheet this car uses when it isn't its chassis's own (a sheet from App Setup, or the racer's own)
  templateId: uuid("template_id").references((): AnyPgColumn => setupTemplates.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A photo of a garage car, shown on its Garage card (base64, resized in the browser before upload)
export const carPhotos = pgTable("car_photos", {
  garageCarId: uuid("garage_car_id")
    .primaryKey()
    .references(() => garageCars.id, { onDelete: "cascade" }),
  image: text("image").notNull(),
  contentType: text("content_type").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  // The full photo the crop was taken from (to crop again later)
  original: text("original"),
  originalType: text("original_type"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// The parts catalog setups pick from (shock oil, springs, diff fluid, tires…): owner_id null = everyone's
export const catalogParts = pgTable("catalog_parts", {
  id: uuid("id").primaryKey().defaultRandom(),
  category: text("category").notNull(), // lib/partKinds key
  brand: text("brand").notNull().default(""),
  name: text("name").notNull(),
  details: jsonb("details").notNull().default({}),
  notes: text("notes"),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  // A racer's own part suggested for everyone's list, waiting for an admin; and the admin's note if declined
  submittedAt: timestamp("submitted_at"),
  reviewNote: text("review_note"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// A reference photo for a catalog part (a body, a tire…), cropped 4:3 in the browser
export const catalogPartPhotos = pgTable("catalog_part_photos", {
  partId: uuid("part_id")
    .primaryKey()
    .references(() => catalogParts.id, { onDelete: "cascade" }),
  image: text("image").notNull(),
  contentType: text("content_type").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// What a racer hides on the Summary, per chassis family ("xray|x4": every X4 year shares it). Keys: lib/summaryPrefs
export const summaryPrefs = pgTable(
  "summary_prefs",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    family: text("family").notNull(),
    hidden: jsonb("hidden").notNull().default([]),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.family] })],
);
