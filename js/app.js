const APP_NAME    = "Keystone";
const APP_VERSION = "1";
const STORAGE_KEY = "keystone";

let _initRaw = '';
try {
  _initRaw = localStorage.getItem(STORAGE_KEY) || '';
} catch (err) {
  console.error('Keystone: could not access storage on startup.', err);
}
const _initKB  = (new TextEncoder().encode(_initRaw).length / 1024).toFixed(2);

console.log(
  `%cKeystone v${APP_VERSION} Initialized!%c\nStudy smart. Track everything.\nStorage used: ${_initKB} KB`,
  "color: #8b5cf6; font-size: 18px; font-weight: 900;",
  "color: #6b7280; font-size: 12px; margin-top: 4px; display: block;"
);

const SUBJECTS = [
  { key: 'physics', name: 'Physics',    icon: 'ph-magnet',     color: 'rgb(244, 63, 94)' },
  { key: 'chem',    name: 'Chemistry',  icon: 'ph-atom',       color: 'rgb(59, 130, 246)' },
  { key: 'maths',   name: 'Maths',      icon: 'ph-calculator', color: 'rgb(139, 92, 246)' },
  { key: 'mock',    name: 'Mock Tests', icon: 'ph-exam',       color: 'rgb(255, 143, 63)' }
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

const KEYBOARD_SHORTCUTS = {
  '1':'home', 
  '2':'taskflow', 
  '3':'notes',
  '4':'tests',
  '5':'errors'
};


if (typeof marked !== 'undefined') {
  marked.setOptions({ breaks: true, gfm: true });
}



// --- UTILITY FUNCTIONS --- //

// Unified ID generator to prevent collisions
function generateId() {
  if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 11);
}

// IDs are interpolated into HTML attributes and element IDs, so only accept
// a conservative character set. Anything else (e.g. from an imported backup)
// is replaced with a freshly generated ID.
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function safeId(id) {
  return typeof id === "string" && SAFE_ID_RE.test(id) ? id : generateId();
}

function getLevenshteinDistance(s1, s2) {
  s1 = s1.toLowerCase();
  s2 = s2.toLowerCase();
  if (s1.length < s2.length) [s1, s2] = [s2, s1];
  let costs = Array.from({ length: s2.length + 1 }, (_, i) => i);
  for (let i = 0; i < s1.length; i++) {
    let last = i;
    for (let j = 0; j < s2.length; j++) {
      let temp = costs[j + 1];
      costs[j + 1] = Math.min(
        costs[j + 1] + 1,
        costs[j] + 1,
        last + (s1[i] === s2[j] ? 0 : 1)
      );
      last = temp;
    }
  }
  return costs[s2.length];
}

// Deep clone helper for transactional updates
function deepClone(obj) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(obj); } catch { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(obj));
}

function dayKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Convert a date (Date object, exact "YYYY-MM-DD" string, or full timestamp)
// into the user's local calendar day. Date-only strings are parsed as local
// dates so they don't shift a day west of UTC.
function toLocalDate(value) {
  if (value === null || value === undefined || value === '') return null;

  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (match) {
      const year  = Number(match[1]);
      const month = Number(match[2]) - 1;
      const day   = Number(match[3]);
      const d = new Date(year, month, day);
      if (d.getFullYear() === year && d.getMonth() === month && d.getDate() === day) {
        return d;
      }
      return null;
    }
  }

  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Value for an <input type="date">, always in the local calendar day.
function toDateInputValue(value) {
  const d = toLocalDate(value);
  return d ? dayKey(d) : '';
}

function getBackupFilename() {
  const now = new Date();
  const monthShort = MONTH_NAMES_SHORT[now.getMonth()];
  const day = String(now.getDate()).padStart(2, '0');
  return `keystone-backup-${monthShort}-${day}.json`;
}

function checkStorageSize() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.error('Keystone: could not check storage size.', err);
    return;
  }
  if (!raw) return;
  
  // TextEncoder accurately converts strings to UTF-8 bytes
  const bytes = new TextEncoder().encode(raw).length;
  const MB = bytes / (1024 * 1024);
  
  if (MB > 4) {
    const warningMsg = `Storage size is ${MB.toFixed(2)}MB. Approaching the 5MB limit.`;
    console.warn("Keystone:", warningMsg);
    showToast(warningMsg, 'error');
  }
}

// debounce with flush() and isPending() for safe cleanup on unload
function debounce(fn, ms) {
  let timer;
  let lastArgs;
  let pending = false;
  function wrapped(...args) {
    lastArgs = args;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      pending = false;
      fn(...args);
    }, ms);
  }
  wrapped.cancel = () => {
    clearTimeout(timer);
    timer = null;
    pending = false;
    lastArgs = null;
  };
  // Immediately invoke pending callback
  wrapped.flush = () => {
    if (pending) {
      clearTimeout(timer);
      timer = null;
      pending = false;
      fn(...lastArgs);
      lastArgs = null;
      return true;
    }
    return false;
  };
  // [Check if a debounced call is pending (used to avoid overwriting local edits during cross-tab sync)
  wrapped.isPending = () => pending;
  return wrapped;
}

function subjectByKey(key) {
  return SUBJECTS.find(s => s.key === key) || SUBJECTS[0];
}

// Destructive actions ask before removing data.
function confirmDelete(message) {
  return window.confirm(message);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

// Day keys are used as object properties and split into date parts elsewhere,
// so only real local calendar days in YYYY-MM-DD form are accepted.
function isValidDayKey(key) {
  return typeof key === "string" && DAY_KEY_RE.test(key) && toLocalDate(key) !== null;
}

function validateData(data) {
  if (!isPlainObject(data)) return false;
  if (!isPlainObject(data.tracker)) return false;
  if (!isPlainObject(data.tracker.days)) return false;

  for (const [key, day] of Object.entries(data.tracker.days)) {
    if (!isValidDayKey(key)) return false;
    if (!isPlainObject(day)) return false;
    if (!Array.isArray(day.todos)) return false;
    if (day.todos.some(todo =>
      !isPlainObject(todo) ||
      (todo.id !== undefined && typeof todo.id !== "string") ||
      (todo.text !== undefined && typeof todo.text !== "string") ||
      (todo.completed !== undefined && typeof todo.completed !== "boolean") ||
      (todo.createdAt !== undefined && !Number.isSafeInteger(todo.createdAt))
    )) return false;
    if (day.dailyStatus !== undefined) {
      if (!isPlainObject(day.dailyStatus)) return false;
      if (Object.values(day.dailyStatus).some(value => typeof value !== "boolean")) return false;
    }
  }

  if (!Array.isArray(data.tracker.dailyTasks)) return false;
  if (data.tracker.dailyTasks.some(task =>
    !isPlainObject(task) ||
    (task.id !== undefined && typeof task.id !== "string") ||
    (task.text !== undefined && typeof task.text !== "string") ||
    (task.createdAt !== undefined && !Number.isSafeInteger(task.createdAt))
  )) return false;

  if (!Array.isArray(data.tests)) return false;
  if (data.tests.some(test => !isPlainObject(test))) return false;
  if (!Array.isArray(data.errors)) return false;
  if (data.errors.some(error => !isPlainObject(error))) return false;

  return true;
}


// --- STORAGE LAYER --- //

const Storage = {
  _cache: null,

  _defaultData() {
    return {
      version: 1,
      notes: { content: "" },
      tracker: { days: {}, dailyTasks: [] },
      deadline: { date: null, label: 'Until deadline' },
      globalTodos: [],
      tests: [],
      errors: []
    };
  },

  // Transactional update: clone --> modify --> validate --> atomic swap.
  // If anything fails the original _cache is left untouched.
  transaction(fn) {
    const current = this.read();
    const draft = deepClone(current);

    try {
      const result = fn(draft);

      // Validate the entire draft before committing
      if (!validateData(draft)) {
        console.error("Keystone: transaction validation failed; keeping original state");
        showToast('Failed to save data. Please try again.', 'error');
        return false;
      }

      // Atomically replace cache only after validation passes
      this._cache = draft;

      // Persist to localStorage
      const saved = this.write();
      if (!saved) {
        this._cache = current;
        return false;
      }

      return result !== undefined ? result : true;
    } catch (err) {
      console.error("Keystone: transaction failed; keeping original state", err);
      showToast('Storage full! Please export and clear old data.', 'error');
      this._cache = current;
      return false;
    }
  },

  _normalizeData(data) {
    const normalized = this._defaultData();

    if (!data || typeof data !== "object") {
      return normalized;
    }

    // Notes
    if (data.notes && typeof data.notes === "object") {
      normalized.notes = {
        content:
          typeof data.notes.content === "string"
            ? data.notes.content
            : ""
      };
    }

    // Deadline
    if (data.deadline && typeof data.deadline === "object") {
      // Store a plain calendar day so <input type="date"> always receives a
      // compatible value, even if an older backup used a full timestamp.
      const deadlineDate = typeof data.deadline.date === "string"
        ? toLocalDate(data.deadline.date)
        : null;
      normalized.deadline = {
        date: deadlineDate ? dayKey(deadlineDate) : null,
        label: typeof data.deadline.label === "string" ? data.deadline.label : 'Until deadline'
      };
    }

    // Tracker
    // Only daily todos are kept; legacy session/question data is ignored.
    if (data.tracker && typeof data.tracker === "object") {
      // Daily task definitions (shared by every day)
      normalized.tracker.dailyTasks = [];
      // Maps original (possibly unsafe) IDs to the sanitized IDs so per-day
      // completion status keys can be rewritten consistently.
      const dailyIdMap = new Map();
      if (Array.isArray(data.tracker.dailyTasks)) {
        const seenDailyIds = new Set();
        normalized.tracker.dailyTasks = data.tracker.dailyTasks
          .filter(t => t && typeof t === "object")
          .map(t => {
            const originalId = typeof t.id === "string" && t.id.trim() !== "" ? t.id : null;
            const id = safeId(originalId || "");
            if (originalId) dailyIdMap.set(originalId, id);
            return {
              id,
              text:      typeof t.text === "string" ? t.text : "",
              createdAt: Number.isSafeInteger(t.createdAt) ? t.createdAt : Date.now()
            };
          })
          .filter(t => {
            if (t.text.trim() === "" || seenDailyIds.has(t.id)) return false;
            seenDailyIds.add(t.id);
            return true;
          });
      }

      const validDailyIds = new Set(normalized.tracker.dailyTasks.map(t => t.id));

      if (data.tracker.days && typeof data.tracker.days === "object") {
        normalized.tracker.days = {};

        for (const [key, day] of Object.entries(data.tracker.days)) {
          // Ignore malformed day keys (including "__proto__") instead of
          // letting them create broken Taskflow state or mutate prototypes.
          if (!isValidDayKey(key)) continue;
          // A null/non-object day used to throw here, which made read() fall
          // back to an empty dataset and silently discard every valid day.
          if (!day || typeof day !== "object") continue;

          normalized.tracker.days[key] = { todos: [], dailyStatus: {} };

          // Todos
          if (Array.isArray(day.todos)) {
            const seenTodoIds = new Set();
            normalized.tracker.days[key].todos = day.todos
              .filter(t => t && typeof t === "object")
              .map(t => ({
                id:       safeId(t.id),
                text:     typeof t.text === "string" ? t.text : "",
                completed: !!t.completed,
                createdAt: Number.isSafeInteger(t.createdAt) ? t.createdAt : Date.now()
              }))
              .filter(t => {
                if (t.text.trim() === "" || seenTodoIds.has(t.id)) return false;
                seenTodoIds.add(t.id);
                return true;
              });
          }

          // Per-day completion status for recurring daily tasks
          if (day.dailyStatus && typeof day.dailyStatus === "object") {
            for (const [taskId, completed] of Object.entries(day.dailyStatus)) {
              const mappedId = dailyIdMap.get(taskId) || (SAFE_ID_RE.test(taskId) ? taskId : null);
              if (mappedId && validDailyIds.has(mappedId) && completed === true) {
                normalized.tracker.days[key].dailyStatus[mappedId] = true;
              }
            }
          }
        }
      }
    }

    // Global Todos (Taskset)
    normalized.globalTodos = [];
    if (data && Array.isArray(data.globalTodos)) {
      const seenGlobalIds = new Set();
      normalized.globalTodos = data.globalTodos
        .filter(t => t && typeof t === "object")
        .map(t => {
          let status = 'todo';
          if (t.status && ['todo', 'doing', 'done'].includes(t.status)) {
            status = t.status;
          } else if (t.completed === true) {
            status = 'done';
          }
          return {
            id:       safeId(t.id),
            text:     typeof t.text === "string" ? t.text : "",
            status:   status,
            createdAt: Number.isSafeInteger(t.createdAt) ? t.createdAt : Date.now()
          };
        })
        .filter(t => {
          if (t.text.trim() === "" || seenGlobalIds.has(t.id)) return false;
          seenGlobalIds.add(t.id);
          return true;
        });
    } else {
      normalized.globalTodos = [];
    }

    // Normalize Tests
    normalized.tests = [];
    if (Array.isArray(data.tests)) {
      const seenTestIds = new Set();
      normalized.tests = data.tests
        .filter(t => t && typeof t === "object")
        .map(t => {
          const totalMarks = Number.isFinite(t.totalMarks) && t.totalMarks > 0 ? t.totalMarks : 300;
          const obtainedRaw = Number.isFinite(t.obtainedMarks) ? t.obtainedMarks : 0;
          const accuracyRaw = Number.isFinite(t.accuracy) ? t.accuracy : 0;
          return {
            id: safeId(t.id),
            date: typeof t.date === "string" && !isNaN(new Date(t.date).getTime()) ? t.date : new Date().toISOString(),
            name: typeof t.name === "string" ? t.name : "Untitled Test",
            totalMarks,
            obtainedMarks: Math.min(Math.max(obtainedRaw, 0), totalMarks),
            accuracy: Math.min(Math.max(accuracyRaw, 0), 100),
            rank: Number.isFinite(Number(t.rank)) && Number(t.rank) >= 1 ? Number(t.rank) : (parseInt(t.rank, 10) >= 1 ? parseInt(t.rank, 10) : null)
          };
        })
        .filter(t => {
          if (seenTestIds.has(t.id)) return false;
          seenTestIds.add(t.id);
          return true;
        });
    }

    // Normalize Errors
    normalized.errors = [];
    if (Array.isArray(data.errors)) {
      const seenErrorIds = new Set();
      normalized.errors = data.errors
        .filter(e => e && typeof e === "object")
        .map(e => ({
          id: safeId(e.id),
          date: typeof e.date === "string" && !isNaN(new Date(e.date).getTime()) ? e.date : new Date().toISOString(),
          subject: typeof e.subject === "string" && SUBJECTS.some(s => s.key === e.subject) ? e.subject : "physics",
          chapter: typeof e.chapter === "string" ? e.chapter : "General",
          errorType: typeof e.errorType === "string" ? e.errorType : "Conceptual Gap",
          takeaway: typeof e.takeaway === "string" ? e.takeaway : ""
        }))
        .filter(e => {
          if (seenErrorIds.has(e.id)) return false;
          seenErrorIds.add(e.id);
          return true;
        });
    }

    return normalized;
  },

  read() {
    if (this._cache) return this._cache;

    const tmpKey = STORAGE_KEY + "_tmp";

    // Prefer the main key, but fall back to the temp backup when the main
    // copy is missing *or corrupt* (e.g. an interrupted write).
    for (const key of [STORAGE_KEY, tmpKey]) {
      let raw = null;
      try {
        raw = localStorage.getItem(key);
      } catch (err) {
        console.error(`Keystone: could not access ${key}.`, err);
        continue;
      }
      if (!raw) continue;

      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Stored data is not an object");
        }

        const normalized = this._normalizeData(parsed);
        if (!validateData(normalized)) {
          throw new Error("Stored data failed validation");
        }

        this._cache = normalized;

        if (key === tmpKey) {
          console.warn("Recovering storage from temporary backup...");
          try {
            localStorage.setItem(STORAGE_KEY, raw);
            localStorage.removeItem(tmpKey);
          } catch (err) {
            console.error("Keystone: could not promote temporary backup", err);
          }
        }

        return this._cache;
      } catch (err) {
        console.error(`Keystone: failed to read ${key}. Trying next source.`, err);
      }
    }

    this._cache = this._defaultData();
    return this._cache;
  },

  write() {
    try {
      if (!validateData(this._cache)) {
        console.error("Refusing to save invalid data.");
        return false;
      }
      const json = JSON.stringify(this._cache);
      // Write to temp first, then overwrite real, then clean up
      localStorage.setItem(STORAGE_KEY + "_tmp", json);
      localStorage.setItem(STORAGE_KEY, json);
      localStorage.removeItem(STORAGE_KEY + "_tmp");
      return true;
    } catch (err) {
      if (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
        console.error("Keystone: Storage limit exceeded.", err);
        showToast('Storage full! Please export your data and clear old data.', 'error');
      } else {
        console.error("Keystone: storage write error", err);
      }
      return false;
    }
  },

  replaceAll(data) {
    // Normalize and validate before replacing cache
    const normalized = this._normalizeData(data);
    if (!validateData(normalized)) {
      console.error("Refusing to replace with invalid data");
      return false;
    }
    const previous = this._cache;
    this._cache = normalized;
    if (!this.write()) {
      // Persisting failed (e.g. quota); keep the in-memory state consistent
      // with what is actually stored.
      this._cache = previous;
      return false;
    }
    return true;
  },

  // -- Global Todos ------
  getGlobalTodos() { return deepClone(this.read().globalTodos || []); },
  setGlobalTodos(todos) {
    return this.transaction(draft => { draft.globalTodos = deepClone(todos); });
  },

  // -- Notes ------
  getNotes()       { return this.read().notes.content; },
  setNotes(text)   { return this.transaction(draft => { draft.notes.content = text; }); },
  clearNotes()     { return this.transaction(draft => { draft.notes.content = ''; }); },

  // Ensure a day exists inside a transaction draft: never mutates _cache directly
  _ensureDayInDraft(draft, date) {
    const key  = dayKey(date);
    if (!draft.tracker.days[key]) {
      draft.tracker.days[key] = { todos: [], dailyStatus: {} };
    }
    // Safety fallbacks for older save formats
    if (!draft.tracker.days[key].todos) draft.tracker.days[key].todos = [];
    if (!draft.tracker.days[key].dailyStatus) draft.tracker.days[key].dailyStatus = {};
    return draft.tracker.days[key];
  },

  // -- Todos/Tasks ------
  getTodos(date) {
    const day = this.read().tracker.days[dayKey(date)];
    return day ? deepClone(day.todos || []) : [];
  },
  setTodos(date, todos) {
    return this.transaction(draft => { this._ensureDayInDraft(draft, date).todos = deepClone(todos); });
  },

  // -- Recurring Daily Tasks ------
  getDailyTasks() { return deepClone(this.read().tracker.dailyTasks || []); },
  addDailyTask(task) {
    return this.transaction(draft => {
      if (!Array.isArray(draft.tracker.dailyTasks)) draft.tracker.dailyTasks = [];
      draft.tracker.dailyTasks.unshift(task);
    });
  },
  updateDailyTask(id, text) {
    return this.transaction(draft => {
      const task = (draft.tracker.dailyTasks || []).find(t => t.id === id);
      if (!task) return false;
      task.text = text;
      return true;
    });
  },
  removeDailyTask(id) {
    return this.transaction(draft => {
      const tasks = draft.tracker.dailyTasks || [];
      const before = tasks.length;
      draft.tracker.dailyTasks = tasks.filter(t => t.id !== id);
      if (draft.tracker.dailyTasks.length === before) return false;

      // Remove this task's per-day status from every day
      for (const day of Object.values(draft.tracker.days || {})) {
        if (day.dailyStatus && day.dailyStatus[id]) delete day.dailyStatus[id];
      }
      return true;
    });
  },
  getDailyStatus(date) {
    const day = this.read().tracker.days[dayKey(date)];
    return day && day.dailyStatus ? deepClone(day.dailyStatus) : {};
  },
  setDailyTaskStatus(date, id, completed) {
    return this.transaction(draft => {
      // Never record status for a task that no longer exists
      if (!(draft.tracker.dailyTasks || []).some(t => t.id === id)) return false;
      const day = this._ensureDayInDraft(draft, date);
      if (completed) day.dailyStatus[id] = true;
      else delete day.dailyStatus[id];
      return true;
    });
  },

  // -- Tests ----
  getTests() { return deepClone(this.read().tests || []); },
  addTest(test) { return this.transaction(draft => { draft.tests.push(test); }); },
  removeTest(id) {
    return this.transaction(draft => {
      const before = draft.tests.length;
      draft.tests = draft.tests.filter(t => t.id !== id);
      return draft.tests.length !== before;
    });
  },
  updateTest(id, testData) {
    return this.transaction(draft => {
      const t = draft.tests.find(item => item.id === id);
      if (t) {
        if (testData.name !== undefined) t.name = testData.name;
        if (testData.totalMarks !== undefined) t.totalMarks = testData.totalMarks;
        if (testData.obtainedMarks !== undefined) t.obtainedMarks = testData.obtainedMarks;
        if (testData.date !== undefined) t.date = testData.date;
        if (testData.accuracy !== undefined) t.accuracy = testData.accuracy;
        if (testData.rank !== undefined) t.rank = testData.rank;
        return true;
      }
      return false;
    });
  },

  // -- Errors ----
  getErrors() { return deepClone(this.read().errors || []); },
  addError(error) { return this.transaction(draft => { draft.errors.push(error); }); },
  removeError(id) {
    return this.transaction(draft => {
      const before = draft.errors.length;
      draft.errors = draft.errors.filter(e => e.id !== id);
      return draft.errors.length !== before;
    });
  },
  updateErrorTakeaway(id, takeaway) {
    return this.transaction(draft => {
      const err = draft.errors.find(e => e.id === id);
      if (err) {
        err.takeaway = takeaway;
        return true;
      }
      return false;
    });
  }
};

// --- DOM REFERENCES --- //
const $ = (id) => document.getElementById(id);

const DOM = {
  navItems:       document.querySelectorAll('.nav-item'),
  sectionViews:   document.querySelectorAll('.section-view'),
  toastContainer: $('toastContainer'),

  calendarGrid: $('calendarGrid'),
  calMonthYear: $('calMonthYear'),
  calPrev:      $('calPrev'),
  calNext:      $('calNext'),

  notesInput:         $('notesInput'),
  notesSaveIndicator: $('notesSaveIndicator'),
  notesPreview:       $('notesPreview'),
  notesCount:         $('notesCount'),
  notesClearBtn:      $('notesClearBtn'),

  exportBtn:       $('exportBtn'),
  importBtn:       $('importBtn'),
  importFileInput: $('importFileInput'),
  globalSearchBtn: $('globalSearchBtn'),

  todoInput:          $('todoInput'),
  addBtn:             $('addBtn'),
  todoList:           $('todoList'),
  statsBar:           $('statsBar'),
  activeCountEl:      $('activeCount'),
  progressSection:    $('progressSection'),
  progressFill:       $('progressFill'),
  progressPct:        $('progressPct'),
  clearCompletedBtn:  $('clearCompletedBtn'),
  dayNameEl:          $('dayName'),
  dayDateEl:          $('dayDate'),
  todayChip:          $('todayChip'),
  contentArea:        $('contentArea'),
  filterTabs:         document.querySelectorAll('#dailyFlowContainer .filter-tabs .filter-tab'),

  dailyTaskAddBtn:    $('dailyTaskAddBtn'),
  dailyTaskList:      $('dailyTaskList'),

  tabDailyFlow:       $('tabDailyFlow'),
  tabTaskset:         $('tabTaskset'),
  dailyFlowContainer: $('dailyFlowContainer'),
  tasksetContainer:   $('tasksetContainer'),
  tasksetClockSection: $('tasksetClockSection'),
  tasksetClockDisplay: $('tasksetClockDisplay'),

  globalTodoInput:         $('globalTodoInput'),
  globalAddBtn:            $('globalAddBtn'),
  kanbanTodoList:          $('kanbanTodoList'),
  kanbanDoingList:         $('kanbanDoingList'),
  kanbanDoneList:          $('kanbanDoneList'),
  kanbanTodoCount:         $('kanbanTodoCount'),
  kanbanDoingCount:        $('kanbanDoingCount'),
  kanbanDoneCount:         $('kanbanDoneCount'),
  globalStatsBar:          $('globalStatsBar'),
  globalActiveCount:       $('globalActiveCount'),
  globalProgressSection:   $('globalProgressSection'),
  globalProgressFill:      $('globalProgressFill'),
  globalProgressPct:       $('globalProgressPct'),
  globalClearCompletedBtn: $('globalClearCompletedBtn'),

  // Tests Dashboard
  testStatsCards:    $('testStatsCards'),
  testLineChart:     $('testLineChart'),
  testHistoryList:   $('testHistoryList'),
  addTestForm:       $('addTestForm'),
  testNameInput:     $('testNameInput'),
  testDateInput:     $('testDateInput'),
  testTotalInput:    $('testTotalInput'),
  testObtainedInput: $('testObtainedInput'),
  testAccuracyInput: $('testAccuracyInput'),
  testRankInput:     $('testRankInput'),

  // Error Log
  addErrorForm:      $('addErrorForm'),
  errorLogList:      $('errorLogList'),
  errorSubjectSelect:$('errorSubjectSelect'),
  errorSubjectTrigger: $('errorSubjectTrigger'),
  errorChapterInput: $('errorChapterInput'),
  errorTypeSelect:   $('errorTypeSelect'),
  errorTypeTrigger:  $('errorTypeTrigger'),
  errorTakeawayInput:$('errorTakeawayInput'),
  errorSubjectFilters: $('errorSubjectFilters'),
  errorTypeFilters:    $('errorTypeFilters'),
  generatePdfBtn:    $('generatePdfBtn'),

  // PDF Preview
  pdfOverlay:      $('pdfOverlay'),
  pdfFrame:        $('pdfFrame'),
  pdfModalTitle:   $('pdfModalTitle'),
  pdfModalFile:    $('pdfModalFile'),
  pdfPrintBtn:     $('pdfPrintBtn'),
  pdfCloseBtn:     $('pdfCloseBtn'),
  pdfCancelBtn:    $('pdfCancelBtn'),

  // Global Search
  gsOverlay:           $('gsOverlay'),
  gsInput:             $('gsInput'),
  gsResults:           $('gsResults'),
  gsModeBadge:         $('gsModeBadge'),
  daysTillCard:        $('daysTillCard'),
  daysTillHeader:      $('daysTillHeader'),
  daysTillInputs:      $('daysTillInputs'),
  daysTillValue:       $('daysTillValue'),
  daysTillLabel:       $('daysTillLabel'),
  deadlineDate:        $('deadlineDate'),
  deadlineLabel:       $('deadlineLabel'),
  saveDeadlineBtn:     $('saveDeadlineBtn'),
  clearDeadlineBtn:    $('clearDeadlineBtn')
};

// --- DAYS TILL CARD --- //

function calculateDaysTill(deadline) {
  if (!deadline) return null;

  const target = toLocalDate(deadline);
  if (!target) return null;

  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);

  // Round instead of ceil so DST changes don't create an off-by-one day.
  return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function renderDaysTill() {
  const data = Storage.read();
  const deadline = data.deadline || { date: null, label: 'Until deadline' };
  
  const daysLeft = calculateDaysTill(deadline.date);
  
  if (daysLeft !== null) {
    if (daysLeft > 0) {
      DOM.daysTillValue.textContent = `${daysLeft} days`;
    } else if (daysLeft === 0) {
      DOM.daysTillValue.textContent = `Today!`;
    } else {
      DOM.daysTillValue.textContent = `${Math.abs(daysLeft)} days ago`;
    }
  } else {
    DOM.daysTillValue.textContent = '--';
  }
  
  DOM.daysTillLabel.textContent = deadline.label || 'Until deadline';
}

DOM.daysTillCard.addEventListener('click', (e) => {
  if (e.target.closest('input, button')) return;
  DOM.daysTillHeader.style.display = 'none';
  DOM.daysTillInputs.style.display = 'flex';
  
  const data = Storage.read();
  DOM.deadlineDate.value = data.deadline?.date || '';
  DOM.deadlineLabel.value = data.deadline?.label || '';
});

// Close edit mode when clicking outside the card
document.addEventListener('click', (e) => {
  if (!DOM.daysTillCard.contains(e.target)) {
    DOM.daysTillHeader.style.display = 'flex';
    DOM.daysTillInputs.style.display = 'none';
  }
});

DOM.saveDeadlineBtn.addEventListener('click', () => {
  const date = DOM.deadlineDate.value;
  let label = DOM.deadlineLabel.value.trim() || 'Until deadline';
  
  if (!date) {
    showToast("Please select a date", 'error');
    return;
  }
  
  if (label.length > 20) {
    label = label.substring(0, 20);
    showToast("Label limited to 20 characters", 'neutral');
  }
  
  Storage.transaction(draft => {
    draft.deadline = { date, label };
  });
  
  DOM.daysTillHeader.style.display = 'flex';
  DOM.daysTillInputs.style.display = 'none';
  renderDaysTill();
});

DOM.clearDeadlineBtn.addEventListener('click', () => {
  Storage.transaction(draft => {
    draft.deadline = { date: null, label: 'Until deadline' };
  });

  DOM.deadlineDate.value = '';
  DOM.deadlineLabel.value = '';

  DOM.daysTillHeader.style.display = 'flex';
  DOM.daysTillInputs.style.display = 'none';

  renderDaysTill();
});

renderDaysTill();

// --- TOAST NOTIFICATION --- //

function showToast(message, state = 'neutral') {
  if (!DOM.toastContainer) return;
  const toast = document.createElement('div');
  toast.className = 'toast ' + state;
  toast.textContent = message;
  DOM.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('out');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

let activeSection = 'home';

function switchSection(name) {
  activeSection = name;
  DOM.navItems.forEach(item =>
    item.classList.toggle('active', item.dataset.section === name)
  );
  DOM.sectionViews.forEach(view =>
    view.classList.toggle('active', view.dataset.section === name)
  );

  // Resize charts after their section becomes visible
  requestAnimationFrame(() => {
    try {
      if (name === 'tests') {
        if (chartInstances.testLineChart) chartInstances.testLineChart.resize();
      }
    } catch (e) { console.error("Chart resize error:", e); }
  });
}

DOM.navItems.forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    switchSection(item.dataset.section);
  });
});

if (DOM.globalSearchBtn) {
  DOM.globalSearchBtn.addEventListener('click', () => GlobalSearch.open());
}

// --- CALENDAR --- //
let calYear  = new Date().getFullYear();
let calMonth = new Date().getMonth();

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear()
      && a.getMonth()    === b.getMonth()
      && a.getDate()     === b.getDate();
}

function navigateCalendar(delta) {
  calMonth += delta;
  if (calMonth < 0)  { calMonth = 11; calYear--; }
  if (calMonth > 11) { calMonth = 0;  calYear++; }
  renderCalendar();
}

function renderCalendar() {
  DOM.calMonthYear.textContent = `${MONTH_NAMES[calMonth]} ${calYear}`;
  
  const fragment = document.createDocumentFragment();

  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const today = new Date();
  const tests = Storage.getTests();

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(calYear, calMonth, d);
    const cell = document.createElement('div');
    cell.className = 'calendar-day';
    cell.style.cursor = 'pointer';
    
    if (isSameDay(dateObj, today)) cell.classList.add('today');

    const dayTests = tests.filter(t => dayKey(new Date(t.date)) === dayKey(dateObj));
    let examHtml = '';
    if (dayTests.length > 0) {
      examHtml = `
        <div class="exam-list">
          ${dayTests.map(test => `
            <div class="exam-card" data-id="${escapeAttr(test.id)}">
              <span class="exam-name">${escapeHtml(test.name)}</span>
              <span class="exam-marks">${test.obtainedMarks}/${test.totalMarks}</span>
            </div>
          `).join('')}
        </div>
      `;
    }

    cell.innerHTML = `
      <span class="cal-dow">${DAY_NAMES_SHORT[dateObj.getDay()]}</span>
      <span class="cal-date">${d}</span>
      ${examHtml}
    `;
    
    cell.addEventListener('click', () => {
      tfSelectedYear = calYear;
      tfSelectedMonth = calMonth;
      tfSelectedDay = d;
      switchSection('taskflow');
      tsSwitchTab('daily');
      tfSwitchDay();
    });

    cell.querySelectorAll('.exam-card').forEach(examCard => {
      examCard.addEventListener('click', (e) => {
        e.stopPropagation();
        switchSection('tests');
      });
    });

    fragment.appendChild(cell);
  }
  
  DOM.calendarGrid.innerHTML = '';
  DOM.calendarGrid.appendChild(fragment);
}

DOM.calPrev.addEventListener('click', () => navigateCalendar(-1));
DOM.calNext.addEventListener('click', () => navigateCalendar(1));
renderCalendar();


// -- NOTES -- //
const saveNotesDebounced = debounce(() => {
  if (Storage.setNotes(DOM.notesInput.value)) {
    DOM.notesSaveIndicator.textContent = 'All changes saved';
    DOM.notesSaveIndicator.classList.remove('saving');
  } else {
    DOM.notesSaveIndicator.textContent = 'Save failed';
  }
}, 500);

function updateNotesCount() {
  const text  = DOM.notesInput.value;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const chars = text.length;
  DOM.notesCount.textContent = `${words} word${words !== 1 ? 's' : ''} · ${chars} char${chars !== 1 ? 's' : ''}`;
}

function handleNotesChange() {
  DOM.notesSaveIndicator.textContent = 'Saving...';
  DOM.notesSaveIndicator.classList.add('saving');
  saveNotesDebounced();
  updateNotesCount();
}

// Render markdown into the preview div
function renderNotesMarkdown() {
  DOM.notesPreview.innerHTML = renderMarkdown(DOM.notesInput.value);
}

let notesClearConfirm = false;
let notesClearTimer   = null;

function handleNotesClear() {
  if (!DOM.notesInput.value.trim()) {
    showToast('Notes are already empty', 'neutral');
    return;
  }

  if (!notesClearConfirm) {
    notesClearConfirm = true;
    DOM.notesClearBtn.classList.add('confirm');
    DOM.notesClearBtn.innerHTML = '<i class="ph-fill ph-check-fat"></i>';
    showToast('Click again to confirm clearing notes', 'neutral');
    clearTimeout(notesClearTimer);
    notesClearTimer = setTimeout(() => {
      notesClearConfirm = false;
      DOM.notesClearBtn.classList.remove('confirm');
      DOM.notesClearBtn.innerHTML = '<i class="ph ph-trash"></i>';
    }, 3000);
    return;
  }

  clearTimeout(notesClearTimer);
  notesClearConfirm = false;
  DOM.notesClearBtn.classList.remove('confirm');
  DOM.notesClearBtn.innerHTML = '<i class="ph ph-trash"></i>';
  if (!Storage.clearNotes()) {
    showToast('Failed to clear notes', 'error');
    return;
  }
  DOM.notesInput.value = '';
  DOM.notesSaveIndicator.textContent = 'All changes saved';
  DOM.notesSaveIndicator.classList.remove('saving');
  updateNotesCount();
  renderNotesMarkdown();
  showToast('Notes cleared', 'success');
}

DOM.notesInput.value = Storage.getNotes();
DOM.notesSaveIndicator.textContent = 'All changes saved';
DOM.notesSaveIndicator.classList.remove('saving');
updateNotesCount();
renderNotesMarkdown();

DOM.notesInput.addEventListener('input', handleNotesChange);
DOM.notesClearBtn.addEventListener('click', handleNotesClear);

const notesWrapper = document.querySelector('.notes-wrapper');

DOM.notesInput.addEventListener('focus', () => {
  notesWrapper.classList.add('editing');
});

DOM.notesInput.addEventListener('blur', () => {
  notesWrapper.classList.remove('editing');
  renderNotesMarkdown();
});

// Enter edit mode from the preview, whether clicked or activated by keyboard.
function enterNotesEdit() {
  notesWrapper.classList.add('editing');
  requestAnimationFrame(() => {
    DOM.notesInput.focus();
  });
}

DOM.notesPreview.addEventListener('click', enterNotesEdit);
DOM.notesPreview.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    enterNotesEdit();
  }
});

DOM.notesInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    notesWrapper.classList.remove('editing');
    renderNotesMarkdown();
    DOM.notesPreview.focus();
    return;
  }
  // Let Shift+Tab move focus out of the editor; plain Tab inserts spaces.
  if (e.key !== 'Tab' || e.shiftKey) return;
  e.preventDefault();
  const ta = DOM.notesInput;
  const start = ta.selectionStart, end = ta.selectionEnd;
  ta.value = ta.value.substring(0, start) + '  ' + ta.value.substring(end);
  ta.selectionStart = ta.selectionEnd = start + 2;
  handleNotesChange();
});


// --- CHART.JS SETUP --- //
const chartInstances = {};

function destroyChart(id) {
  if (chartInstances[id]) {
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

if (typeof Chart !== 'undefined') {
  Chart.defaults.color = '#6b6b6b';
  Chart.defaults.borderColor = 'rgba(255,255,255,0.05)';
  Chart.defaults.font.family = "'Space Grotesk', sans-serif";
}

// TEST DASHBOARD LOGIC
let errFilterSubject = 'all';
let errFilterType = 'all';
let editingTestId = null;

function renderTestDashboard() {
  const tests = Storage.getTests().slice().sort((a, b) => new Date(a.date) - new Date(b.date));

  // 1. Stats Cards
  if (tests.length === 0) {
    DOM.testStatsCards.innerHTML = `
      <div class="stat-card"><div class="stat-icon"><i class="ph-fill ph-flag-checkered"></i></div><div class="stat-label">Last Test</div><div class="stat-value">N/A</div></div>
      <div class="stat-card"><div class="stat-icon"><i class="ph-fill ph-chart-line-up"></i></div><div class="stat-label">Predicted Score</div><div class="stat-value">N/A</div></div>
      <div class="stat-card"><div class="stat-icon"><i class="ph-fill ph-target"></i></div><div class="stat-label">Avg Accuracy</div><div class="stat-value">N/A</div></div>
    `;
  } else {
    const last = tests[tests.length - 1];
    const last3 = tests.slice(-3);
    
    const avgObtained = last3.reduce((sum, t) => sum + t.obtainedMarks, 0) / last3.length;
    const avgTotal = last3.reduce((sum, t) => sum + t.totalMarks, 0) / last3.length;
    const avgAcc = last3.reduce((sum, t) => sum + t.accuracy, 0) / last3.length;
    
    DOM.testStatsCards.innerHTML = `
      <div class="stat-card">
        <div class="stat-icon"><i class="ph-fill ph-flag-checkered"></i></div>
        <div class="stat-label">Last Test</div>
        <div class="stat-value">${last.obtainedMarks} / ${last.totalMarks}</div>
        <div class="stat-sub">${escapeHtml(last.name)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon"><i class="ph-fill ph-chart-line-up"></i></div>
        <div class="stat-label">Predicted Score</div>
        <div class="stat-value">${Math.round(avgObtained)} / ${Math.round(avgTotal)}</div>
        <div class="stat-sub">Avg of last 3 tests</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon"><i class="ph-fill ph-target"></i></div>
        <div class="stat-label">Avg Accuracy</div>
        <div class="stat-value">${avgAcc.toFixed(1)}%</div>
        <div class="stat-sub">Last 3 tests</div>
      </div>
    `;
  }

  // 2. Line Chart
  renderTestLineChart(tests);

  // 3. History List
  const fragment = document.createDocumentFragment();

  if (tests.length === 0) {
    const emptyMsg = document.createElement('div');
    emptyMsg.style = 'grid-column: 1 / -1;text-align:center;padding:2rem 1rem;color:var(--muted);font-size:0.85rem';
    emptyMsg.textContent = 'No tests logged yet.';
    fragment.appendChild(emptyMsg);
  } else {
    [...tests].reverse().forEach(t => {
      const item = document.createElement('div');
      item.className = 'test-card'; 

      let actionsHtml = '';
      let contentHtml = '';

      if (editingTestId === t.id) {
        const dateVal = toDateInputValue(t.date);
        contentHtml = `
          <div style="display:flex; flex-direction:column; gap:1rem;">
            <div class="form-group" style="margin-bottom:0; min-width:0;">
              <label class="form-label" style="font-size: 0.85rem; margin-bottom: 0.3rem;">Date Taken</label>
              <input type="date" class="form-input" id="testEditDate-${escapeAttr(t.id)}" value="${dateVal}">
            </div>
            <div class="form-group" style="margin-bottom:0; min-width:0;">
              <label class="form-label" style="font-size: 0.85rem; margin-bottom: 0.3rem;">Test Name</label>
              <input type="text" class="form-input" id="testEditName-${escapeAttr(t.id)}" value="${escapeAttr(t.name)}">
            </div>
            <div class="form-row" style="margin-bottom:0; display:flex; gap:1rem;">
              <div class="form-group" style="flex:1; margin-bottom:0; min-width:0;">
                <label class="form-label" style="font-size: 0.85rem; margin-bottom: 0.3rem;">Total Marks</label>
                <input type="number" class="form-input" id="testEditTotal-${escapeAttr(t.id)}" value="${t.totalMarks}" min="1">
              </div>
              <div class="form-group" style="flex:1; margin-bottom:0; min-width:0;">
                <label class="form-label" style="font-size: 0.85rem; margin-bottom: 0.3rem;">Obtained</label>
                <input type="number" class="form-input" id="testEditObtained-${escapeAttr(t.id)}" value="${t.obtainedMarks}" min="0">
              </div>
            </div>
            <div class="form-row" style="margin-bottom:0; display:flex; gap:1rem;">
              <div class="form-group" style="flex:1; margin-bottom:0; min-width:0;">
                <label class="form-label" style="font-size: 0.85rem; margin-bottom: 0.3rem;">Accuracy (%)</label>
                <input type="number" class="form-input" id="testEditAccuracy-${escapeAttr(t.id)}" step="0.1" value="${t.accuracy}" min="0" max="100">
              </div>
              <div class="form-group" style="flex:1; margin-bottom:0; min-width:0;">
                <label class="form-label" style="font-size: 0.85rem; margin-bottom: 0.3rem;">Rank (Opt)</label>
                <input type="number" class="form-input" id="testEditRank-${escapeAttr(t.id)}" value="${t.rank !== null && t.rank !== undefined ? t.rank : ''}" placeholder="e.g. 42" min="1">
              </div>
            </div>
            <div class="error-edit-actions" style="margin-top: 0.5rem;">
              <button class="error-save-btn test-save-btn" data-id="${escapeAttr(t.id)}"><i class="ph ph-check"></i> Save</button>
              <button class="error-cancel-btn test-cancel-btn" data-id="${escapeAttr(t.id)}"><i class="ph ph-x"></i> Cancel</button>
            </div>
          </div>
        `;
      } else {
        actionsHtml = `
          <div class="error-actions-top">
            <button class="error-action-btn error-edit-btn test-edit-btn" data-id="${escapeAttr(t.id)}" aria-label="Edit test">
              <i class="ph ph-pencil-simple"></i>
            </button>
            <button class="error-action-btn error-delete-btn test-delete-btn" data-id="${escapeAttr(t.id)}" aria-label="Delete test">
              <i class="ph ph-trash"></i>
            </button>
          </div>
        `;
        const rankTag = t.rank !== null && t.rank !== undefined ? `<span class="test-tag" style="background: rgba(139, 92, 246, 0.15);color: rgb(139, 92, 246)">Rank #${t.rank}</span>` : '';
        contentHtml = `
          <div class="test-content">
            <div class="test-tags">
                <span class="test-tag" style="background: rgba(92, 155, 212, 0.15);color: var(--info)">${t.obtainedMarks}/${t.totalMarks}</span>
                <span class="test-tag" style="background: rgba(212, 134, 76, 0.15);color: var(--accent)">${t.accuracy}% Acc</span>
                ${rankTag}
            </div>
            <div class="test-name">${escapeHtml(t.name)}</div>
            <div class="test-date">${new Date(t.date).toLocaleDateString()}</div>
          </div>
        `;
      }

      item.innerHTML = actionsHtml + contentHtml;
      fragment.appendChild(item);
    });
  }
  
  DOM.testHistoryList.innerHTML = '';
  DOM.testHistoryList.appendChild(fragment);

  if (editingTestId) {
    const nameInput = document.getElementById(`testEditName-${editingTestId}`);
    if (nameInput) {
      nameInput.focus();
      nameInput.setSelectionRange(nameInput.value.length, nameInput.value.length);
    }
  }

  // Tests drive the calendar's exam cards, so keep the calendar in sync after
  // adding, editing, or deleting a test.
  renderCalendar();
}

function renderTestLineChart(tests) {
  try {
    destroyChart('testLineChart');

    if (typeof Chart === 'undefined') return;

    const ctx = DOM.testLineChart.getContext('2d');
    const accentColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--accent').trim() || '#d4864c';
    const infoColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--info').trim() || '#5c9bd4';

    if (tests.length === 0) {
      chartInstances.testLineChart = new Chart(ctx, {
        type: 'line',
        data: { labels: [], datasets: [{ data: [] }] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#6b6b6b' } },
            y: { beginAtZero: true, max: 100, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#6b6b6b' } }
          },
          plugins: { legend: { display: false } }
        },
        plugins: [{
          id: 'emptyMessage',
          afterDraw: (chart) => {
            const { ctx: c, width, height } = chart;
            c.save();
            c.font = '12px "Space Grotesk"';
            c.fillStyle = '#6b6b6b';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('No test data to plot', width / 2, height / 2);
            c.restore();
          }
        }]
      });
      return;
    }

    const maxMarks = Math.max(...tests.map(t => t.totalMarks), 100);
    const labels = tests.map(t => new Date(t.date).toLocaleDateString());
    const dataMarks = tests.map(t => t.obtainedMarks);
    const dataRanks = tests.map(t => (t.rank !== null && t.rank !== undefined ? t.rank : null));

    chartInstances.testLineChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Obtained Marks',
            data: dataMarks,
            yAxisID: 'y',
            borderColor: accentColor,
            backgroundColor: accentColor + '1a',
            fill: true,
            tension: 0.4,
            pointRadius: 6,
            pointHoverRadius: 8,
            pointBackgroundColor: accentColor,
            pointBorderColor: accentColor,
            hitRadius: 32,
            borderWidth: 4,
          },
          {
            label: 'Rank',
            data: dataRanks,
            yAxisID: 'y1',
            borderColor: infoColor,
            backgroundColor: infoColor + '1a',
            fill: false,
            tension: 0.4,
            pointRadius: 6,
            pointHoverRadius: 8,
            pointBackgroundColor: infoColor,
            pointBorderColor: infoColor,
            hitRadius: 32,
            borderWidth: 3,
            spanGaps: true,
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: 3,
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#6b6b6b', font: { size: 10 } } },
          y: {
            type: 'linear',
            display: true,
            position: 'left',
            beginAtZero: true,
            max: maxMarks,
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#6b6b6b', font: { size: 10 } }
          },
          y1: {
            type: 'linear',
            display: tests.some(t => t.rank !== null && t.rank !== undefined),
            position: 'right',
            reverse: true, // Rank 1 at top, lower rank goes to bottom
            beginAtZero: false,
            min: 1,
            grid: { drawOnChartArea: false },
            ticks: { color: '#6b6b6b', font: { size: 10 } }
          }
        },
        plugins: {
          legend: { display: true, labels: { color: '#b0b0b0', font: { family: 'Space Grotesk' } } },
          tooltip: {
            callbacks: {
              title: (items) => tests[items[0].dataIndex].name,
              label: (ctx) => {
                const t = tests[ctx.dataIndex];
                if (ctx.dataset.label === 'Obtained Marks') {
                  return ` Score: ${ctx.raw} / ${t.totalMarks} (${t.accuracy}%)`;
                } else if (ctx.dataset.label === 'Rank') {
                  return t.rank !== null && t.rank !== undefined ? ` Rank: #${t.rank}` : null;
                }
                return '';
              }
            }
          }
        }
      }
    });
  } catch (e) {
    console.error("Test line chart render error:", e);
    showToast('Error rendering Test Line Chart', 'error');
  }
}



// Validate marks/accuracy for both new tests and edits.
function parseTestMetrics(totalValue, obtainedValue, accuracyValue) {
  const totalMarks = Number(totalValue);
  const obtainedMarks = Number(obtainedValue);
  const accuracy = Number(accuracyValue);

  if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
    return { error: 'Total marks must be greater than 0' };
  }
  if (!Number.isFinite(obtainedMarks) || obtainedMarks < 0) {
    return { error: 'Obtained marks cannot be negative' };
  }
  if (obtainedMarks > totalMarks) {
    return { error: 'Obtained marks cannot exceed total marks' };
  }
  if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100) {
    return { error: 'Accuracy must be between 0 and 100' };
  }

  return { totalMarks, obtainedMarks, accuracy };
}

// Set default date to today on load
if (DOM.testDateInput) {
  DOM.testDateInput.value = toDateInputValue(new Date());
}

if (DOM.addTestForm) {
  DOM.addTestForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    // Safely parse the date string to avoid timezone off-by-one errors
    const dateStr = DOM.testDateInput.value;
    let testDate = new Date(); // fallback to now
    
    if (dateStr) {
      const parts = dateStr.split('-');
      // parts[0] = year, parts[1] = month (0-indexed), parts[2] = day
      testDate = new Date(parts[0], parts[1] - 1, parts[2]);
      testDate.setHours(new Date().getHours(), new Date().getMinutes()); // Add current time so it sorts correctly
    }

    const rankVal = DOM.testRankInput.value.trim();
    const rank = rankVal !== '' ? Math.max(1, parseInt(rankVal, 10) || 1) : null;
    const metrics = parseTestMetrics(
      DOM.testTotalInput.value,
      DOM.testObtainedInput.value,
      DOM.testAccuracyInput.value
    );

    if (metrics.error) {
      showToast(metrics.error, 'error');
      return;
    }

    const test = {
      id: generateId(),
      date: testDate.toISOString(),
      name: DOM.testNameInput.value.trim() || 'Mock Test',
      totalMarks: metrics.totalMarks,
      obtainedMarks: metrics.obtainedMarks,
      accuracy: metrics.accuracy,
      rank
    };
    if (!Storage.addTest(test)) return;
    showToast('Test logged successfully', 'success');
    DOM.addTestForm.reset();
    DOM.testTotalInput.value = 300;
    DOM.testRankInput.value = '';
    
    // Reset the date picker to today after submission
    DOM.testDateInput.value = toDateInputValue(new Date());
    
    renderTestDashboard();
  });
}

if (DOM.testHistoryList) {
  DOM.testHistoryList.addEventListener('click', (e) => {
    const editBtn = e.target.closest('.test-edit-btn');
    const cancelBtn = e.target.closest('.test-cancel-btn');
    const saveBtn = e.target.closest('.test-save-btn');
    const deleteBtn = e.target.closest('.test-delete-btn');

    if (editBtn) {
      editingTestId = editBtn.dataset.id;
      renderTestDashboard();
    } else if (cancelBtn) {
      editingTestId = null;
      renderTestDashboard();
    } else if (saveBtn) {
      const id = saveBtn.dataset.id;
      const dateInput = document.getElementById(`testEditDate-${id}`);
      const nameInput = document.getElementById(`testEditName-${id}`);
      const totalInput = document.getElementById(`testEditTotal-${id}`);
      const obtainedInput = document.getElementById(`testEditObtained-${id}`);
      const accuracyInput = document.getElementById(`testEditAccuracy-${id}`);
      const rankInput = document.getElementById(`testEditRank-${id}`);

      if (nameInput && totalInput && obtainedInput) {
        const dateStr = dateInput ? dateInput.value : '';
        let testDate = new Date();
        if (dateStr) {
          const parts = dateStr.split('-');
          testDate = new Date(parts[0], parts[1] - 1, parts[2]);
          testDate.setHours(new Date().getHours(), new Date().getMinutes());
        }

        const name = nameInput.value.trim() || 'Mock Test';
        const metrics = parseTestMetrics(
          totalInput.value,
          obtainedInput.value,
          accuracyInput ? accuracyInput.value : 0
        );

        if (metrics.error) {
          showToast(metrics.error, 'error');
          return;
        }

        const rankVal = rankInput ? rankInput.value.trim() : '';
        const rank = rankVal !== '' ? Math.max(1, parseInt(rankVal, 10) || 1) : null;

        if (!Storage.updateTest(id, {
          name,
          date: testDate.toISOString(),
          totalMarks: metrics.totalMarks,
          obtainedMarks: metrics.obtainedMarks,
          accuracy: metrics.accuracy,
          rank
        })) {
          renderTestDashboard();
          return;
        }

        editingTestId = null;
        renderTestDashboard();
        showToast('Test updated', 'success');
      }
    } else if (deleteBtn) {
      if (!confirmDelete('Delete this test?')) return;
      if (!Storage.removeTest(deleteBtn.dataset.id)) return;
      showToast('Test removed', 'neutral');
      renderTestDashboard();
    }
  });
}


// ERROR LOG LOGIC

// Text -> symbol replacements for rendered error takeaways. Stored takeaways keep
// their original text; these only apply at render/export time. Matching is
// case-sensitive and whole-token (so "spin" does not become "spπn").
const ERROR_SYMBOL_REPLACEMENTS = [
  // Greek letters
  ['pi', 'π'], ['PI', 'Π'],
  ['theta', 'θ'], ['THETA', 'Θ'],
  ['alpha', 'α'], ['ALPHA', 'Α'],
  ['beta', 'β'], ['BETA', 'Β'],
  ['gamma', 'γ'], ['GAMMA', 'Γ'],
  ['delta', 'δ'], ['DELTA', 'Δ'],
  ['epsilon', 'ε'], ['EPSILON', 'Ε'],
  ['zeta', 'ζ'], ['ZETA', 'Ζ'],
  ['eta', 'η'], ['ETA', 'Η'],
  ['iota', 'ι'], ['IOTA', 'Ι'],
  ['kappa', 'κ'], ['KAPPA', 'Κ'],
  ['lambda', 'λ'], ['LAMBDA', 'Λ'],
  ['mu', 'μ'], ['MU', 'Μ'],
  ['nu', 'ν'], ['NU', 'Ν'],
  ['xi', 'ξ'], ['XI', 'Ξ'],
  ['omicron', 'ο'], ['OMICRON', 'Ο'],
  ['rho', 'ρ'], ['RHO', 'Ρ'],
  ['sigma', 'σ'], ['SIGMA', 'Σ'],
  ['tau', 'τ'], ['TAU', 'Τ'],
  ['upsilon', 'υ'], ['UPSILON', 'Υ'],
  ['phi', 'φ'], ['PHI', 'Φ'],
  ['chi', 'χ'], ['CHI', 'Χ'],
  ['psi', 'ψ'], ['PSI', 'Ψ'],
  ['omega', 'ω'], ['OMEGA', 'Ω'],

  // Calculus / math
  ['integral', '∫'],
  ['summation_s', 'Σ'],
  ['product_s', '∏'],
  ['partial', '∂'],
  ['inf', '∞'],
  ['sqrt', '√'],
  ['cuberoot', '∛'],
  ['approxeq', '≈'],
  ['neq', '≠'],
  ['leq', '≤'],
  ['geq', '≥'],
  ['plusminus', '±'],
  ['cross', '×'],
  ['divide_s', '÷'],
  ['proportional', '∝'],
  ['belongsto', '∈'],
  ['notbelongsto', '∉'],
  ['subset_s', '⊂'],
  ['subseteq', '⊆'],
  ['superset_s', '⊃'],
  ['supersetq', '⊇'],
  ['intersection_s', '∩'],
  ['union_s', '∪'],
  ['nabla', '∇'],
  ['del', '∇'],
  ['gradient', '∇'],
  ['cdot', '·'],

  // Arrows / logic
  ['->', '→'],
  ['=>', '⇒'],
  ['<=>', '⇔'],
  ['<-', '←'],
  ['<=', '⇐'],
  ['<->', '↔'],
  ['iff', '⇔'],

  // Physics / chemistry
  ['deg', '°'],
  ['ohm', 'Ω'],
  ['micro_s', 'μ'],
  ['h-bar', 'ℏ'],
  ['equilibriumeq', '⇌'],

  // Superscript & subscript
  ['^2', '²'],
  ['^3', '³'],
  ['^-1', '⁻¹'],
  ['_0', '₀'],
  ['_1', '₁'],
  ['_2', '₂'],
  ['_n', 'ₙ']
];

let errorSymbolRegex = null;
let errorSymbolLookup = null;

function replaceErrorSymbols(text) {
  if (typeof text !== 'string' || text.length === 0) return text;

  if (!errorSymbolRegex) {
    // Longest first so overlapping terms win (e.g. "theta" before "eta").
    const entries = ERROR_SYMBOL_REPLACEMENTS
      .slice()
      .sort((a, b) => b[0].length - a[0].length);

    errorSymbolLookup = new Map(entries);
    const pattern = entries.map(([from]) => {
      const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const leftBoundary = /^[A-Za-z]/.test(from) ? '(?<![A-Za-z])' : '';
      const rightBoundary = /[A-Za-z]$/.test(from) ? '(?![A-Za-z])' : '';
      return `${leftBoundary}${escaped}${rightBoundary}`;
    }).join('|');

    errorSymbolRegex = new RegExp(pattern, 'g');
  }

  return text.replace(errorSymbolRegex, match => errorSymbolLookup.get(match));
}

function getErrorTypeColor(type) {
  switch (type) {
    case 'Conceptual Gap':   return 'rgb(244, 63, 94)';
    case 'Silly Mistake':    return 'rgb(59, 130, 246)';
    case 'Calculation Error':return 'rgb(139, 92, 246)';
    case 'Others':           return 'rgb(107, 107, 107)';
    default: return 'rgb(107, 107, 107)';
  }
}

// Convert an rgb()/rgba() colour into rgba() with the requested opacity.
// Appending a hex suffix to an rgb() string (e.g. `rgb(...)22`) is invalid CSS.
function colorWithAlpha(color, alpha) {
  const match = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(String(color));
  if (match) return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${alpha})`;
  return color;
}

function syncErrorFilterTabs() {
  if (DOM.errorSubjectFilters) {
    DOM.errorSubjectFilters.querySelectorAll('.filter-tab').forEach(btn => {
      const active = btn.dataset.filter === errFilterSubject;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }
  if (DOM.errorTypeFilters) {
    DOM.errorTypeFilters.querySelectorAll('.filter-tab').forEach(btn => {
      const active = btn.dataset.filter === errFilterType;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }
}

function initErrorFilters() {
  if (!DOM.errorSubjectFilters || !DOM.errorTypeFilters) return;

  const subjectFilters = [
    { key: 'all', name: 'All Subjects' },
    ...SUBJECTS.map(s => ({ key: s.key, name: s.name }))
  ];
  // Removed old tags, added Others
  const typeFilters = [
    { key: 'all', name: 'All Types' },
    { key: 'Conceptual Gap', name: 'Conceptual' },
    { key: 'Silly Mistake', name: 'Silly' },
    { key: 'Calculation Error', name: 'Calculation' },
    { key: 'Others', name: 'Others' }
  ];

  // MISSING EVENT LISTENER: Enable adding errors to the log
  if (DOM.addErrorForm) {
    DOM.addErrorForm.addEventListener('submit', (e) => {
      e.preventDefault();
      
      const subject = DOM.errorSubjectSelect.value;
      const chapter = DOM.errorChapterInput.value.trim();
      const errorType = DOM.errorTypeSelect.value;
      const takeaway = DOM.errorTakeawayInput.value.trim();
    
      if (!chapter) {
        showToast('Please enter a chapter or topic', 'error');
        return;
      }
    
      if (!Storage.addError({
        id: generateId(),
        date: new Date().toISOString(),
        subject,
        chapter,
        errorType,
        takeaway
      })) return;
    
      showToast('Error logged successfully', 'success');
      DOM.addErrorForm.reset();
      if (DOM.errorSubjectSelect) DOM.errorSubjectSelect.value = 'physics';
      DOM.addErrorForm.querySelectorAll('[popovertarget]').forEach(syncCustomSelectTrigger);
      renderErrorLog();
    });
  }

  DOM.errorSubjectFilters.innerHTML = subjectFilters.map(f => 
    `<button class="filter-tab ${f.key === 'all' ? 'active' : ''}" data-filter="${f.key}" role="tab" aria-selected="${f.key === 'all' ? 'true' : 'false'}">${f.name}</button>`
  ).join('');
  
  DOM.errorTypeFilters.innerHTML = typeFilters.map(f => 
    `<button class="filter-tab ${f.key === 'all' ? 'active' : ''}" data-filter="${f.key}" role="tab" aria-selected="${f.key === 'all' ? 'true' : 'false'}">${f.name}</button>`
  ).join('');

  DOM.errorSubjectFilters.querySelectorAll('.filter-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      errFilterSubject = btn.dataset.filter;
      syncErrorFilterTabs();
      renderErrorLog();
    });
  });

  DOM.errorTypeFilters.querySelectorAll('.filter-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      errFilterType = btn.dataset.filter;
      syncErrorFilterTabs();
      renderErrorLog();
    });
  });

  syncErrorFilterTabs();
}

let editingErrorId = null;

function createErrorCard(e) {
  const subj = subjectByKey(e.subject);
  const typeColor = getErrorTypeColor(e.errorType);
  
  const dateObj = new Date(e.date);
  const formattedDate = dateObj.toLocaleDateString(undefined, { 
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' 
  });
  
  let takeawayHtml = '';
  let actionsHtml = '';

  if (editingErrorId === e.id) {
    // Edit Mode UI
    takeawayHtml = `
      <textarea class="error-edit-input" id="errorEditInput-${escapeAttr(e.id)}" rows="4" placeholder="Edit your takeaway...">${escapeHtml(e.takeaway)}</textarea>
      <div class="error-edit-actions">
        <button class="error-save-btn" data-id="${escapeAttr(e.id)}"><i class="ph ph-check"></i> Save</button>
        <button class="error-cancel-btn" data-id="${escapeAttr(e.id)}"><i class="ph ph-x"></i> Cancel</button>
      </div>
    `;
  } else {
    // Normal Mode UI
    const renderedTakeaway = replaceErrorSymbols(e.takeaway || "");
    const parsedTakeaway = renderMarkdown(renderedTakeaway);
    takeawayHtml = `<div class="error-takeaway markdown-body">${parsedTakeaway}</div>`;
    
    actionsHtml = `
      <button class="error-action-btn error-edit-btn" data-id="${escapeAttr(e.id)}" aria-label="Edit description">
        <i class="ph ph-pencil-simple"></i>
      </button>
      <button class="error-action-btn error-delete-btn" data-id="${escapeAttr(e.id)}" aria-label="Delete error">
        <i class="ph ph-trash"></i>
      </button>
    `;
  }
  
  const card = document.createElement('div');
  card.className = 'error-card';
  card.dataset.errorId = e.id;
  card.innerHTML = `
    <div class="error-actions-top">
      ${actionsHtml}
    </div>
    <div class="error-content">
      <h3 class="error-chapter">${escapeHtml(e.chapter)}</h3>
      <p class="error-date">${formattedDate}</p>
      
      <div class="error-tags">
        <span class="error-tag" style="background:${colorWithAlpha(subj.color, 0.13)};color:${subj.color}">
          <i class="ph-fill ${subj.icon}"></i> ${subj.name}
        </span>
        <span class="error-tag" style="background:${colorWithAlpha(typeColor, 0.13)};color:${typeColor}">
          ${escapeHtml(e.errorType)}
        </span>
      </div>
      
      <div class="error-divider"></div>
      
      ${takeawayHtml}
    </div>
  `;
  return card;
}

function renderErrorLog() {
  if (!DOM.errorLogList) return;
  
  let errors = Storage.getErrors();
  if (errFilterSubject !== 'all') errors = errors.filter(e => e.subject === errFilterSubject);
  if (errFilterType !== 'all') errors = errors.filter(e => e.errorType === errFilterType);

  // Drop edit mode if the error being edited is no longer visible.
  if (editingErrorId && !errors.some(e => e.id === editingErrorId)) {
    editingErrorId = null;
  }

  DOM.errorLogList.innerHTML = '';
  
  if (errors.length === 0) {
    DOM.errorLogList.innerHTML = '<div class="error-empty-state">No errors match your filters.</div>';
    return;
  }

  // 1. Group by Subject
  const subjectOrder = ['physics', 'chem', 'maths'];
  const groupedBySubject = {};
  SUBJECTS.forEach(s => groupedBySubject[s.key] = []);
  
  errors.forEach(e => {
    if (!groupedBySubject[e.subject]) groupedBySubject[e.subject] = [];
    groupedBySubject[e.subject].push(e);
  });

  // Render
  const subjectKeys = [...subjectOrder, ...Object.keys(groupedBySubject).filter(k => !subjectOrder.includes(k))];
  
  subjectKeys.forEach(sKey => {
    const sGroup = groupedBySubject[sKey];
    if (!sGroup || sGroup.length === 0) return;

    // Render Subject Header
    const subj = subjectByKey(sKey);
    const subjHeader = document.createElement('h2');
    subjHeader.className = 'error-subject-header';
    subjHeader.textContent = subj.name;
    DOM.errorLogList.appendChild(subjHeader);

    // 2. Cluster by Chapter Similarity
    const clusters = [];
    sGroup.forEach(err => {
      let found = false;
      for (const cluster of clusters) {
        if (getLevenshteinDistance(err.chapter, cluster.representative) <= 3) {
          cluster.errors.push(err);
          found = true;
          break;
        }
      }
      if (!found) {
        clusters.push({ representative: err.chapter, errors: [err] });
      }
    });

    // Sort clusters by latest date of oldest member (Newest first)
    clusters.sort((a, b) => {
      const minA = Math.min(...a.errors.map(e => new Date(e.date).getTime()));
      const minB = Math.min(...b.errors.map(e => new Date(e.date).getTime()));
      return minB - minA;
    });

    // Render clusters
    clusters.forEach(cluster => {
      const clusterEl = document.createElement('div');
      clusterEl.className = 'error-chapter-subgroup';
      
      const clusterHeader = document.createElement('h3');
      clusterHeader.className = 'error-chapter-header';
      clusterHeader.textContent = cluster.representative;
      clusterEl.appendChild(clusterHeader);
      
      const gridEl = document.createElement('div');
      gridEl.className = 'error-chapter-grid';
      clusterEl.appendChild(gridEl);
      
      // Sort errors in subgroup (Earliest first)
      cluster.errors.sort((a, b) => new Date(a.date) - new Date(b.date));

      cluster.errors.forEach(e => {
        gridEl.appendChild(createErrorCard(e));
      });
      DOM.errorLogList.appendChild(clusterEl);
    });
  });

  // Focus the textarea if we are editing
  if (editingErrorId) {
    const ta = document.getElementById(`errorEditInput-${editingErrorId}`);
    if (ta) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }
}

if (DOM.errorLogList) {
  DOM.errorLogList.addEventListener('click', (e) => {
    const editBtn = e.target.closest('.error-edit-btn');
    const cancelBtn = e.target.closest('.error-cancel-btn');
    const saveBtn = e.target.closest('.error-save-btn');
    const deleteBtn = e.target.closest('.error-delete-btn');

    if (editBtn) {
      editingErrorId = editBtn.dataset.id;
      renderErrorLog();
    } else if (cancelBtn) {
      editingErrorId = null;
      renderErrorLog();
    } else if (saveBtn) {
      const id = saveBtn.dataset.id;
      const textarea = document.getElementById(`errorEditInput-${id}`);
      if (textarea) {
        const newTakeaway = textarea.value.trim();
        if (!Storage.updateErrorTakeaway(id, newTakeaway)) return;
        editingErrorId = null;
        renderErrorLog();
        showToast('Error updated', 'success');
      }
    } else if (deleteBtn) {
      if (!confirmDelete('Delete this error entry?')) return;
      if (!Storage.removeError(deleteBtn.dataset.id)) return;
      showToast('Error removed', 'neutral');
      renderErrorLog();
    }
  });
}

// --- PDF EXPORT (ERROR LOG) --- //

function pdfFormatDate(value, long = false) {
  const date = new Date(value);
  if (isNaN(date.getTime())) return 'Unknown date';
  return long
    ? date.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function pdfRoman(num) {
  const table = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let result = '';
  let n = num;
  for (const [value, glyph] of table) {
    while (n >= value) { result += glyph; n -= value; }
  }
  return result || 'I';
}

function pdfTakeawayHtml(raw) {
  if (!raw || !String(raw).trim()) return '<p class="empty">No takeaway recorded.</p>';
  const rendered = replaceErrorSymbols(String(raw));
  if (typeof marked !== 'undefined' && typeof DOMPurify !== 'undefined') {
    try {
      return sanitizeHtml(marked.parse(rendered));
    } catch (err) {
      console.error('Markdown parsing failed for PDF:', err);
    }
  }
  return '<p>' + escapeHtml(rendered).replace(/\n/g, '<br>') + '</p>';
}

function pdfStylesheet() {
  return `
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body {
      font-family: 'Liberation Serif', 'Times New Roman', Times, Georgia, serif;
      color: #111111;
      background: #ffffff;
      font-size: 11pt;
      line-height: 1.6;
    }
    @page {
      size: A4;
      margin: 20mm 19mm 20mm 19mm;
      @bottom-left {
        content: "Keystone — Error Log";
        font-family: 'Liberation Serif', 'Times New Roman', serif;
        font-style: italic;
        font-size: 9pt;
        color: #333333;
      }
      @bottom-center {
        content: counter(page) " of " counter(pages);
        font-family: 'Liberation Serif', 'Times New Roman', serif;
        font-size: 10pt;
        color: #111111;
      }
    }
    /* Firefox ignores @page margin boxes but supports page counters in a
       fixed element. Chrome/Safari use the margin boxes above. */
    .print-footer { display: none; }
    @supports (-moz-appearance: none) {
      @media print {
        body { padding-bottom: 8mm; }
        .print-footer {
          display: flex;
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          justify-content: space-between;
          padding: 0 19mm;
          font-family: 'Liberation Serif', 'Times New Roman', serif;
          font-size: 9pt;
          color: #333333;
        }
        .print-footer .print-page::after {
          content: counter(page);
          counter-increment: page;
        }
      }
    }
    @media screen {
      body { background: #3d3d3d; padding: 28px 16px 40px; }
      .sheet {
        width: 210mm;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 28px;
      }
      .intro, .subject {
        background: #ffffff;
        padding: 20mm 19mm 20mm 19mm;
        min-height: 297mm;
        box-shadow: 0 10px 44px rgba(0, 0, 0, 0.45);
      }
    }
    @media print {
      body { background: #ffffff; }
      .sheet { display: block; width: auto; margin: 0; padding: 0; }
    }
    .title-block {
      text-align: center;
      border-top: 2.5px solid #111111;
      border-bottom: 4px double #111111;
      padding: 22px 10px 18px;
      margin-bottom: 26px;
    }
    .title-block .eyebrow {
      font-size: 9.5pt;
      font-weight: 700;
      letter-spacing: 0.34em;
      text-transform: uppercase;
    }
    .title-block h1 {
      font-size: 27pt;
      font-weight: 700;
      line-height: 1.15;
      margin: 10px 0 6px;
    }
    .title-block .subtitle { font-style: italic; font-size: 11.5pt; color: #222222; }
    .title-block .meta { font-size: 9.5pt; color: #333333; margin-top: 12px; }
    .summary { text-align: center; margin-bottom: 10px; }
    .summary .summary-line { font-size: 11.5pt; }
    .summary .summary-range { font-style: italic; color: #333333; font-size: 10pt; margin-top: 2px; }
    .breakdown { text-align: center; font-size: 10pt; color: #222222; margin-bottom: 26px; }
    .toc { margin-bottom: 8px; }
    .toc h2 {
      text-align: center;
      font-size: 12pt;
      font-weight: 700;
      letter-spacing: 0.22em;
      text-transform: uppercase;
      border-bottom: 1px solid #111111;
      padding-bottom: 6px;
      margin-bottom: 12px;
    }
    .toc-row {
      display: flex;
      align-items: baseline;
      padding: 2.5px 0;
      font-size: 11pt;
    }
    .toc-row.subject-row {
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-size: 10.5pt;
      margin-top: 10px;
    }
    .toc-row.chapter-row { padding-left: 22px; font-style: italic; color: #222222; }
    .toc-row .leader {
      flex: 1;
      border-bottom: 1.5px dotted #777777;
      margin: 0 10px;
      transform: translateY(-3px);
    }
    .toc-row .count { white-space: nowrap; }
    .toc-row.subject-row .count { font-weight: 700; }
    .subject { margin-top: 26px; break-before: page; }
    .subject:first-of-type { margin-top: 0; }
    .subject-head {
      text-align: center;
      border-top: 1px solid #111111;
      border-bottom: 4px double #111111;
      padding: 14px 0 12px;
      margin-bottom: 20px;
      break-after: avoid;
    }
    .subject-head .numeral { font-style: italic; font-size: 13pt; color: #333333; }
    .subject-head h2 {
      font-size: 20pt;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      line-height: 1.2;
      margin: 2px 0 4px;
    }
    .subject-head .subject-count { font-style: italic; font-size: 10pt; color: #333333; }
    .chapter-head {
      font-size: 13.5pt;
      font-weight: 700;
      font-style: italic;
      color: #111111;
      border-bottom: 1px solid #8c8c8c;
      padding-bottom: 4px;
      margin: 26px 0 14px;
      break-after: avoid;
    }
    .entry {
      margin-bottom: 26px;
      padding-top: 16px;
      border-top: 1px solid #d4d4d4;
      break-inside: avoid;
    }
    .chapter-head + .entry {
      border-top: none;
      padding-top: 0;
    }
    .entry-meta {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 16px;
      margin-bottom: 6px;
      break-after: avoid;
    }
    .entry-label {
      font-size: 10pt;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
    }
    .entry-num { margin-right: 10px; letter-spacing: 0; }
    .entry-date { font-style: italic; color: #333333; font-size: 10pt; white-space: nowrap; }
    .takeaway {
      font-size: 11pt;
      line-height: 1.7;
      color: #111111;
      text-align: justify;
      hyphens: auto;
      border-left: 2px solid #a6a6a6;
      padding-left: 16px;
    }
    .takeaway .empty { color: #555555; font-style: italic; }
    .takeaway > *:first-child { margin-top: 0; }
    .takeaway > *:last-child { margin-bottom: 0; }
    .takeaway p { margin-bottom: 0.2em; }
    .takeaway p + p { text-indent: 1.6em; }
    .takeaway h1, .takeaway h2, .takeaway h3, .takeaway h4 {
      font-weight: 700;
      font-style: normal;
      text-align: left;
      margin: 0.9em 0 0.4em;
      color: #111111;
    }
    .takeaway h1 { font-size: 12.5pt; letter-spacing: 0.02em; }
    .takeaway h2 { font-size: 12pt; }
    .takeaway h3 { font-size: 11.5pt; }
    .takeaway h4 { font-size: 11pt; }
    .takeaway hr {
      border: none;
      border-top: 1px solid #8a8a8a;
      width: 42%;
      margin: 1.1em auto;
    }
    .takeaway ul, .takeaway ol { margin-left: 1.4em; margin-bottom: 0.6em; }
    .takeaway ul { list-style-type: disc; }
    .takeaway ol { list-style-type: decimal; }
    .takeaway li { margin-bottom: 0.3em; }
    .takeaway a { color: #111111; }
    .takeaway code {
      background: #f4f4f4;
      border: 1px solid #cccccc;
      color: #111111;
      padding: 0 4px;
      border-radius: 2px;
      font-family: 'Liberation Mono', 'Courier New', monospace;
      font-size: 0.9em;
    }
    .takeaway pre {
      background: #f7f7f5;
      border: 1px solid #b8b8b8;
      border-radius: 2px;
      padding: 10px 12px;
      margin-bottom: 0.7em;
      white-space: pre-wrap;
      word-break: break-word;
      text-align: left;
    }
    .takeaway pre code { background: transparent; border: none; padding: 0; color: #111111; }
    .takeaway blockquote {
      border-left: none;
      padding-left: 18px;
      font-style: italic;
      color: #222222;
      margin-bottom: 0.7em;
      text-align: left;
    }
    .takeaway table { border-collapse: collapse; margin-bottom: 0.8em; }
    .takeaway th, .takeaway td {
      border: 1px solid #999999;
      padding: 5px 8px;
      font-size: 10pt;
      text-align: left;
    }
    .takeaway th { background: #eeeeee; font-weight: 700; }
    .takeaway img { max-width: 100%; }
    .end-note {
      text-align: center;
      color: #111111;
      font-size: 13pt;
      letter-spacing: 0.35em;
      margin-top: 34px;
    }
  `;
}

function buildErrorLogPdf(errors) {
  const subjectLabel = errFilterSubject === 'all'
    ? 'All subjects'
    : subjectByKey(errFilterSubject).name;
  const typeLabel = errFilterType === 'all' ? 'All error types' : errFilterType;

  // Group: subject (in SUBJECTS order) -> chapter -> errors (earliest first)
  const bySubject = new Map();
  errors.forEach(err => {
    if (!bySubject.has(err.subject)) bySubject.set(err.subject, []);
    bySubject.get(err.subject).push(err);
  });

  const subjectKeys = SUBJECTS.map(s => s.key)
    .filter(key => bySubject.has(key))
    .concat([...bySubject.keys()].filter(key => !SUBJECTS.some(s => s.key === key)));

  const structure = subjectKeys.map(key => {
    const byChapter = new Map();
    bySubject.get(key).forEach(err => {
      const chapter = (err.chapter || 'Untitled').trim() || 'Untitled';
      if (!byChapter.has(chapter)) byChapter.set(chapter, []);
      byChapter.get(chapter).push(err);
    });
    const chapters = [...byChapter.entries()].map(([name, items]) => ({
      name,
      items: items.slice().sort((a, b) => new Date(a.date) - new Date(b.date))
    }));
    chapters.sort((a, b) => {
      const latest = list => Math.max(...list.map(e => new Date(e.date).getTime() || 0));
      return latest(b.items) - latest(a.items);
    });
    return { key, subject: subjectByKey(key), chapters, count: bySubject.get(key).length };
  });

  const chapterCount = structure.reduce((sum, s) => sum + s.chapters.length, 0);
  const times = errors.map(e => new Date(e.date).getTime()).filter(t => !isNaN(t));
  const minDate = times.length ? pdfFormatDate(new Date(Math.min(...times))) : null;
  const maxDate = times.length ? pdfFormatDate(new Date(Math.max(...times))) : null;
  const dateRange = !times.length ? '—' : (minDate === maxDate ? minDate : `${minDate} – ${maxDate}`);

  const typeCounts = new Map();
  errors.forEach(e => typeCounts.set(e.errorType, (typeCounts.get(e.errorType) || 0) + 1));
  const breakdown = [...typeCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => `<em>${escapeHtml(type)}</em> ×${count}`)
    .join(' &nbsp;·&nbsp; ');

  const tocHtml = structure.map(group => `
    <div class="toc-row subject-row">
      <span>${escapeHtml(group.subject.name)}</span>
      <span class="leader"></span>
      <span class="count">${group.count} mistake${group.count !== 1 ? 's' : ''}</span>
    </div>
    ${group.chapters.map(ch => `
      <div class="toc-row chapter-row">
        <span>${escapeHtml(ch.name)}</span>
        <span class="leader"></span>
        <span class="count">${ch.items.length}</span>
      </div>`).join('')}`).join('');

  let entryNum = 0;
  const bodyHtml = structure.map((group, groupIndex) => {
    const chaptersHtml = group.chapters.map(ch => `
      <h3 class="chapter-head">${escapeHtml(ch.name)}</h3>
      ${ch.items.map(err => {
        entryNum++;
        return `
        <article class="entry">
          <div class="entry-meta">
            <span class="entry-label"><span class="entry-num">${entryNum}.</span>${escapeHtml(err.errorType)}</span>
            <span class="entry-date">${pdfFormatDate(err.date, true)}</span>
          </div>
          <div class="takeaway">${pdfTakeawayHtml(err.takeaway)}</div>
        </article>`;
      }).join('')}`).join('');

    return `
    <section class="subject">
      <div class="subject-head">
        <div class="numeral">${pdfRoman(groupIndex + 1)}.</div>
        <h2>${escapeHtml(group.subject.name)}</h2>
        <div class="subject-count">${group.count} mistake${group.count !== 1 ? 's' : ''} · ${group.chapters.length} chapter${group.chapters.length !== 1 ? 's' : ''}</div>
      </div>
      ${chaptersHtml}
      ${groupIndex === structure.length - 1 ? '<p class="end-note">•••</p>' : ''}
    </section>`;
  }).join('');

  const filenameBase = `keystone-errors-${dayKey(new Date())}`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(filenameBase)}</title>
<style>${pdfStylesheet()}</style>
</head>
<body>
<main class="sheet">
  <section class="intro">
  <header class="title-block">
    <div class="eyebrow">Keystone</div>
    <h1>Error Log</h1>
    <p class="subtitle">Every mistake, distilled into a takeaway worth remembering.</p>
    <p class="meta">Generated ${pdfFormatDate(new Date(), true)} &nbsp;·&nbsp; ${escapeHtml(subjectLabel)} &nbsp;·&nbsp; ${escapeHtml(typeLabel)}</p>
  </header>

  <div class="summary">
    <p class="summary-line"><strong>${errors.length}</strong> mistakes &nbsp;·&nbsp; <strong>${structure.length}</strong> subjects &nbsp;·&nbsp; <strong>${chapterCount}</strong> chapters</p>
    ${dateRange !== '—' ? `<p class="summary-range">Entries from ${escapeHtml(dateRange)}</p>` : ''}
  </div>
  <p class="breakdown">By error type — ${breakdown}</p>

  <nav class="toc">
    <h2>Contents</h2>
    ${tocHtml}
  </nav>
  </section>

  ${bodyHtml}
</main>
<div class="print-footer" aria-hidden="true">
  <span>Keystone — Error Log</span>
  <span class="print-page"></span>
</div>
</body>
</html>`;

  return { html, filenameBase, title: 'Error Log' };
}

// The generated (already sanitized) HTML is kept here because the sandboxed
// preview iframe has an opaque origin and cannot be read back by the parent.
let pdfPreviewHtml = '';
let pdfLastFocused = null;

// The preview iframe is sandboxed without same-origin access, so its keydown
// events never reach the parent. A tiny bridge inside the frame forwards Escape
// via postMessage; the parent verifies the source before closing the modal.
const PDF_ESCAPE_BRIDGE = '<script>document.addEventListener("keydown",function(e){if(e.key==="Escape"){parent.postMessage({type:"keystone:pdf-escape"},"*");}});<\/script>';

function pdfPreviewDocument(html) {
  return html.includes('</body>')
    ? html.replace('</body>', PDF_ESCAPE_BRIDGE + '</body>')
    : html + PDF_ESCAPE_BRIDGE;
}

function openPdfPreview(pdf) {
  if (!DOM.pdfOverlay || !DOM.pdfFrame) return;
  pdfLastFocused = document.activeElement;
  pdfPreviewHtml = pdf.html;
  DOM.pdfModalTitle.textContent = pdf.title;
  DOM.pdfModalFile.textContent = `${pdf.filenameBase}.pdf`;
  // Printing uses the stored sanitized HTML, not the sandboxed iframe, so the
  // button does not need to wait for the preview to finish loading.
  DOM.pdfPrintBtn.disabled = false;
  DOM.pdfOverlay.classList.add('open');
  DOM.pdfOverlay.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  DOM.pdfFrame.srcdoc = pdfPreviewDocument(pdf.html);
  requestAnimationFrame(() => {
    if (DOM.pdfCloseBtn) DOM.pdfCloseBtn.focus();
  });
}

function closePdfPreview() {
  if (!DOM.pdfOverlay) return;
  DOM.pdfOverlay.classList.remove('open');
  DOM.pdfOverlay.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  pdfPreviewHtml = '';
  if (DOM.pdfFrame) DOM.pdfFrame.srcdoc = '';
  const focusTarget = pdfLastFocused && document.contains(pdfLastFocused)
    ? pdfLastFocused
    : DOM.generatePdfBtn;
  pdfLastFocused = null;
  if (focusTarget) focusTarget.focus();
}

if (DOM.pdfFrame) {
  DOM.pdfFrame.addEventListener('load', () => {
    if (!DOM.pdfOverlay.classList.contains('open')) return;
    DOM.pdfPrintBtn.disabled = false;
  });
}

window.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'keystone:pdf-escape') return;
  if (!DOM.pdfFrame || e.source !== DOM.pdfFrame.contentWindow) return;
  if (DOM.pdfOverlay && DOM.pdfOverlay.classList.contains('open')) closePdfPreview();
});

function printGeneratedPdf(html) {
  // Print from a dedicated popup instead of the sandboxed srcdoc iframe.
  // The opener reference is severed immediately (equivalent to
  // rel="noopener") so the printed document cannot reach back into the app.
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  try { printWindow.opener = null; } catch { /* already detached */ }

  let started = false;
  const start = async () => {
    if (started) return;
    started = true;
    try {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      await printWindow.document.fonts.ready;
    } catch { /* fall through to the print attempt */ }
    printWindow.addEventListener('afterprint', () => {
      printWindow.close();
      closePdfPreview();
    });
    printWindow.focus();
    printWindow.print();
  };

  if (printWindow.document.readyState === 'complete') start();
  else printWindow.addEventListener('load', start, { once: true });
  setTimeout(() => {
    if (!started && printWindow.document.readyState === 'complete') start();
  }, 1500);
  return true;
}

if (DOM.pdfPrintBtn) {
  DOM.pdfPrintBtn.addEventListener('click', () => {
    if (!pdfPreviewHtml) return;
    if (!printGeneratedPdf(pdfPreviewHtml)) {
      showToast('Popup blocked — allow popups to print the PDF', 'error');
    }
  });
}

if (DOM.pdfCloseBtn) DOM.pdfCloseBtn.addEventListener('click', closePdfPreview);
if (DOM.pdfCancelBtn) DOM.pdfCancelBtn.addEventListener('click', closePdfPreview);
if (DOM.pdfOverlay) {
  DOM.pdfOverlay.addEventListener('click', (e) => {
    if (e.target === DOM.pdfOverlay) closePdfPreview();
  });
}
document.addEventListener('keydown', (e) => {
  if (!DOM.pdfOverlay || !DOM.pdfOverlay.classList.contains('open')) return;

  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closePdfPreview();
    return;
  }

  // Keep keyboard focus inside the modal while it is open.
  if (e.key === 'Tab') {
    const focusables = [...DOM.pdfOverlay.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )].filter(el => el.offsetParent !== null);

    if (focusables.length === 0) {
      e.preventDefault();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (!DOM.pdfOverlay.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

if (DOM.generatePdfBtn) {
  DOM.generatePdfBtn.addEventListener('click', () => {
    let errors = Storage.getErrors();
    if (errFilterSubject !== 'all') errors = errors.filter(e => e.subject === errFilterSubject);
    if (errFilterType !== 'all') errors = errors.filter(e => e.errorType === errFilterType);

    if (!errors.length) {
      showToast('No errors match the current filters', 'neutral');
      return;
    }

    const labelEl = DOM.generatePdfBtn.querySelector('span');
    const originalLabel = labelEl ? labelEl.textContent : '';
    DOM.generatePdfBtn.disabled = true;
    if (labelEl) labelEl.textContent = 'Generating…';

    try {
      openPdfPreview(buildErrorLogPdf(errors));
    } catch (err) {
      console.error('PDF generation failed:', err);
      showToast('Failed to generate PDF', 'error');
    } finally {
      DOM.generatePdfBtn.disabled = false;
      if (labelEl) labelEl.textContent = originalLabel;
    }
  });
}

// Initialize filters on load
initErrorFilters();

function renderAll() {
  renderTestDashboard();
  renderErrorLog();
}


// BACKUP & RESTORE
function exportData() {
  // Notes are saved on a 500 ms debounce; flush so the export includes the
  // most recent keystrokes instead of the previous snapshot.
  saveNotesDebounced.flush();

  const payload = {
    app:        APP_NAME,
    version:    APP_VERSION,
    exportedAt: new Date().toISOString(),
    data:       Storage.read()
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  const filename = getBackupFilename();
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showToast(`Backup exported to ${filename}`, 'success');
}

function isValidBackup(parsed) {
  if (!isPlainObject(parsed)) return false;
  if (!isPlainObject(parsed.data)) return false;
  const data = parsed.data;

  if (!validateData(data)) return false;

  if (data.notes !== undefined) {
    if (!isPlainObject(data.notes)) return false;
    if (data.notes.content !== undefined && typeof data.notes.content !== 'string') return false;
  }
  if (data.deadline !== undefined) {
    if (!isPlainObject(data.deadline)) return false;
    if (data.deadline.date !== undefined && data.deadline.date !== null && typeof data.deadline.date !== 'string') return false;
    if (data.deadline.label !== undefined && typeof data.deadline.label !== 'string') return false;
  }
  if (data.globalTodos !== undefined) {
    if (!Array.isArray(data.globalTodos)) return false;
    if (data.globalTodos.some(todo => !isPlainObject(todo))) return false;
  }

  return true;
}

function handleImportFile(file) {
  if (!file) return;
  
  if (!file.name.toLowerCase().endsWith('.json')) {
    showToast('Please select a .json backup file', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!isValidBackup(parsed)) {
        showToast("Invalid backup file format", "error");
        return;
      }
      if (!confirmDelete('Importing this backup will replace all current data. Continue?')) {
        return;
      }
      if (!Storage.replaceAll(parsed.data)) {
        showToast('Failed to import backup. Your existing data was kept.', 'error');
        return;
      }
      // Successful import replaces everything, so drop any pending note save
      // and sync the editor with the imported notes. Otherwise the stale
      // textarea would overwrite the imported notes during unload.
      saveNotesDebounced.cancel();
      DOM.notesInput.value = Storage.getNotes();
      DOM.notesSaveIndicator.textContent = 'All changes saved';
      DOM.notesSaveIndicator.classList.remove('saving');
      updateNotesCount();
      renderNotesMarkdown();
      checkStorageSize();
      showToast('Backup loaded successfully! Reloading…', 'success');
      // Reload immediately; in-memory collections still hold the old data and
      // interacting with them could overwrite the imported backup.
      location.reload();
    } catch (err) {
      console.error(err);
      showToast('Error reading JSON file', 'error');
    }
  };
  reader.onerror = () => showToast('Failed to read file', 'error');
  reader.readAsText(file);
}

DOM.exportBtn.addEventListener('click', exportData);
DOM.importBtn.addEventListener('click', () => DOM.importFileInput.click());
DOM.importFileInput.addEventListener('change', (e) => {
  if (e.target.files && e.target.files.length > 0) {
    handleImportFile(e.target.files[0]);
    e.target.value = '';
  }
});


// -- KEYBOARD SHORTCUTS -- //
function isModalOpen() {
  const pdfOpen = !!(DOM.pdfOverlay && DOM.pdfOverlay.classList.contains('open'));
  const searchOpen = typeof GlobalSearch !== 'undefined' && GlobalSearch.isOpen;
  return pdfOpen || searchOpen;
}

window.addEventListener('keydown', (e) => {
  // Modals own the keyboard while they are open (Escape/Tab/arrows).
  if (isModalOpen()) return;

  // Alt+1-5 switches sections without hijacking the browser's Ctrl/Cmd+1-5
  // tab-switching shortcuts. Match e.code because macOS Option+1 produces
  // characters like "¡" instead of "1" in e.key.
  const sectionShortcut = e.altKey && !e.ctrlKey && !e.metaKey && e.code && e.code.startsWith('Digit')
    ? KEYBOARD_SHORTCUTS[e.code.slice(5)]
    : null;
  if (sectionShortcut) {
    e.preventDefault();
    switchSection(sectionShortcut);
    return;
  }

  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.key === 'ArrowLeft') {
    if (activeSection === 'taskflow') tfNavigateDay(-1);
    else if (activeSection === 'home') navigateCalendar(-1);
  }
  if (e.key === 'ArrowRight') {
    if (activeSection === 'taskflow') tfNavigateDay(1);
    else if (activeSection === 'home') navigateCalendar(1);
  }

  if (e.key === '/' && activeSection === 'taskflow' && !tfEditingId && !tsEditingId) {
    e.preventDefault();
    const tasksetActive = DOM.tabTaskset && DOM.tabTaskset.classList.contains('active');
    const input = tasksetActive ? DOM.globalTodoInput : DOM.todoInput;
    if (input) input.focus();
  }
});

renderAll();
checkStorageSize();


// TASKFLOW FRONTEND LOGIC

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// All HTML produced from user-controlled markdown must pass through here
// before being assigned to innerHTML / srcdoc.
function sanitizeHtml(html) {
  if (typeof DOMPurify === 'undefined') {
    // Fail closed: if the sanitizer failed to load, show plain text.
    return escapeHtml(String(html));
  }
  return DOMPurify.sanitize(String(html), { USE_PROFILES: { html: true } });
}

function renderMarkdown(text) {
  const source = String(text ?? '');
  if (typeof marked === 'undefined' || typeof DOMPurify === 'undefined') {
    return escapeHtml(source).replace(/\n/g, '<br>');
  }
  try {
    return sanitizeHtml(marked.parse(source));
  } catch (err) {
    console.error('Markdown rendering failed:', err);
    return escapeHtml(source).replace(/\n/g, '<br>');
  }
}

// --- SOUND EFFECTS --- //
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } 
    catch(e) { return null; }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playCompletionSfx() {
  try {
    const ctx = getAudioCtx();
    if(!ctx) return;
    const t = ctx.currentTime;
    const osc1 = ctx.createOscillator(), osc2 = ctx.createOscillator(), gain = ctx.createGain();
    osc1.connect(gain); osc2.connect(gain); gain.connect(ctx.destination);
    osc1.type = 'sine'; osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(587.33, t); osc2.frequency.setValueAtTime(880, t);
    osc1.frequency.exponentialRampToValueAtTime(587.33, t + 0.15);
    osc2.frequency.exponentialRampToValueAtTime(1174.66, t + 0.12);
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc1.start(t); osc2.start(t); osc1.stop(t + 0.28); osc2.stop(t + 0.28);
  } catch { /* audio is optional */ }
}

function play100Sfx() {
  try {
    const ctx = getAudioCtx();
    if(!ctx) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = 'sine';
      const start = t + i * 0.12;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      osc.start(start); osc.stop(start + 0.32);
    });
  } catch { /* audio is optional */ }
}

// --- STATE --- //
let tfTodos = [];
let tfDailyTasks = [];
let tfDailyStatus = {};
let tfDailyEditingId = null;
let tfNewDailyTaskId = null;
let tfCurrentFilter = 'all';
let tfEditingId = null;
let tfSelectedYear = 0;
let tfSelectedMonth = 0;
let tfSelectedDay = 1;
let tfIsTransitioning = false;

function tfSelectedDate() { return new Date(tfSelectedYear, tfSelectedMonth, tfSelectedDay); }
function tfIsToday() {
  const now = new Date();
  return tfSelectedYear === now.getFullYear() && tfSelectedMonth === now.getMonth() && tfSelectedDay === now.getDate();
}
function tfGetOrdinalSuffix(n) {
  const s = ['th','st','nd','rd'], v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

function tfNavigateDay(delta) {
  if (tfIsTransitioning) return;
  const d = new Date(tfSelectedYear, tfSelectedMonth, tfSelectedDay + delta);
  tfSelectedYear = d.getFullYear(); tfSelectedMonth = d.getMonth(); tfSelectedDay = d.getDate();
  tfSwitchDay();
}

function tfGoToToday() {
  if (tfIsTransitioning || tfIsToday()) return;
  const now = new Date();
  tfSelectedYear = now.getFullYear(); tfSelectedMonth = now.getMonth(); tfSelectedDay = now.getDate();
  tfSwitchDay();
}

function tfSwitchDay() {
  if (tfIsTransitioning) return;
  tfIsTransitioning = true;
  let finished = false;

  const finishTransition = () => {
    if (finished) return;
    finished = true;
    tfLoadTodos();
    tfEditingId = null; tfDailyEditingId = null; tfNewDailyTaskId = null; tfCurrentFilter = 'all';
    DOM.filterTabs.forEach((t) => { t.classList.remove('active'); t.setAttribute('aria-selected', 'false'); });
    if (DOM.filterTabs[0]) { DOM.filterTabs[0].classList.add('active'); DOM.filterTabs[0].setAttribute('aria-selected', 'true'); }
    tfUpdateDateDisplay();
    tfRender();
    DOM.contentArea.classList.remove('transitioning');
    tfIsTransitioning = false;
  };

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!prefersReducedMotion) {
    DOM.contentArea.classList.add('transitioning');
    setTimeout(finishTransition, 160);
    setTimeout(finishTransition, 500);
  } else {
    finishTransition();
  }
}

function tfUpdateDateDisplay() {
  const d = tfSelectedDate();
  DOM.dayNameEl.textContent = DAY_NAMES[d.getDay()];
  const suffix = tfGetOrdinalSuffix(tfSelectedDay);
  let dateStr = MONTH_NAMES[tfSelectedMonth] + ' ' + tfSelectedDay + suffix;
  if (tfSelectedYear !== new Date().getFullYear()) dateStr += ', ' + tfSelectedYear;
  
  DOM.dayDateEl.textContent = dateStr;
  DOM.todayChip.style.display = tfIsToday() ? 'none' : 'inline-flex';
  DOM.dayNameEl.classList.toggle('is-today', tfIsToday());
  DOM.dayDateEl.classList.toggle('is-today', tfIsToday());
}

function tfLoadTodos() {
  tfTodos = Storage.getTodos(tfSelectedDate());
  tfDailyTasks = Storage.getDailyTasks();
  tfDailyStatus = Storage.getDailyStatus(tfSelectedDate());
}
function tfSaveTodos() { return Storage.setTodos(tfSelectedDate(), tfTodos); }
function tfGetFilteredTodos() {
  switch (tfCurrentFilter) {
    case 'active': return tfTodos.filter(t => !t.completed);
    case 'completed': return tfTodos.filter(t => t.completed);
    default: return tfTodos;
  }
}

function tfRender() {
  const filtered = tfGetFilteredTodos();
  const activeTodos = tfTodos.filter(t => !t.completed);
  const completedTodos = tfTodos.filter(t => t.completed);
  const total = tfTodos.length;

  if (total > 0) {
    DOM.statsBar.style.display = 'flex';
    DOM.progressSection.style.display = 'block';
    DOM.activeCountEl.textContent = activeTodos.length;
    const pct = Math.round((completedTodos.length / total) * 100);
    DOM.progressFill.style.width = pct + '%';
    DOM.progressPct.textContent = pct + '%';
  } else {
    DOM.statsBar.style.display = 'none';
    DOM.progressSection.style.display = 'none';
  }

  DOM.clearCompletedBtn.style.display = completedTodos.length > 0 ? 'inline-flex' : 'none';
  tfRenderDailyTasks();
  DOM.todoList.innerHTML = '';

  if (filtered.length === 0) {
    let emptyMsg, emptyTitle, emptyIcon;
    if (tfCurrentFilter === 'active' && total > 0) {
      emptyTitle = 'No active tasks'; emptyMsg = 'Everything is done. Well played.'; emptyIcon = 'ph ph-smiley';
    } else if (tfCurrentFilter === 'completed' && total > 0) {
      emptyTitle = 'Nothing completed yet'; emptyMsg = 'Complete some tasks to see them here.'; emptyIcon = 'ph ph-check-circle';
    } else {
      emptyTitle = 'All clear'; emptyMsg = 'Add your first task to get started.'; emptyIcon = 'ph ph-clipboard-text';
    }
    DOM.todoList.innerHTML = `<div class="empty-state"><div class="empty-icon"><i class="${emptyIcon}"></i></div><p class="empty-title">${escapeHtml(emptyTitle)}</p><p class="empty-desc">${escapeHtml(emptyMsg)}</p></div>`;
    return;
  }

  filtered.forEach((todo, index) => {
    const item = document.createElement('div');
    item.className = 'todo-item' + (todo.completed ? ' completed' : '');
    item.style.animationDelay = Math.min(index * 0.04, 0.4) + 's';
    item.dataset.id = todo.id;

    if (tfEditingId === todo.id) {
      item.innerHTML = `
        <div class="checkbox-wrapper">
          <input type="checkbox" ${todo.completed ? 'checked' : ''} aria-label="Mark task complete">
          <div class="checkbox-visual"><svg viewBox="0 0 16 16"><polyline points="3.5 8 6.5 11 12.5 5"/></svg></div>
        </div>
        <input type="text" class="edit-input" value="${escapeAttr(todo.text)}" maxlength="200" aria-label="Edit task">
        <div class="todo-actions" style="opacity:1">
          <button class="action-btn save-btn" aria-label="Save edit" title="Save"><i class="ph ph-check"></i></button>
          <button class="action-btn cancel-btn" aria-label="Cancel edit" title="Cancel"><i class="ph ph-x"></i></button>
        </div>`;
    } else {
      item.innerHTML = `
        <div class="checkbox-wrapper">
          <input type="checkbox" ${todo.completed ? 'checked' : ''} aria-label="Mark task complete">
          <div class="checkbox-visual"><svg viewBox="0 0 16 16"><polyline points="3.5 8 6.5 11 12.5 5"/></svg></div>
        </div>
        <span class="todo-text">${escapeHtml(todo.text)}</span>
        <div class="todo-actions">
          <button class="action-btn edit-btn" aria-label="Edit task" title="Edit"><i class="ph ph-pencil-simple"></i></button>
          <button class="action-btn delete" aria-label="Delete task" title="Delete"><i class="ph ph-trash"></i></button>
        </div>`;
    }

    DOM.todoList.appendChild(item);

    const checkbox = item.querySelector('input[type="checkbox"]');
    checkbox.addEventListener('change', () => tfToggleTodo(todo.id));

    if (tfEditingId === todo.id) {
      const editInput = item.querySelector('.edit-input');
      const saveBtn = item.querySelector('.save-btn');
      const cancelBtn = item.querySelector('.cancel-btn');

      requestAnimationFrame(() => {
        editInput.focus();
        editInput.setSelectionRange(editInput.value.length, editInput.value.length);
      });

      const save = () => {
        const newText = editInput.value.trim();
        if (newText && newText !== todo.text) {
          const t = tfTodos.find(x => x.id === todo.id);
          if (t) t.text = newText;
          if (!tfSaveTodos()) {
            tfEditingId = null;
            tfTodos = Storage.getTodos(tfSelectedDate());
            tfRender();
            return;
          }
          showToast('Task updated', 'success');
        }
        tfEditingId = null;
        tfRender();
      };

      editInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); save(); }
        if (e.key === 'Escape') { tfEditingId = null; tfRender(); }
      });

      saveBtn.addEventListener('click', save);
      cancelBtn.addEventListener('click', () => { tfEditingId = null; tfRender(); });
    } else {
      const editBtn = item.querySelector('.edit-btn');
      if (editBtn) editBtn.addEventListener('click', () => { tfEditingId = todo.id; tfRender(); });

      const deleteBtn = item.querySelector('.action-btn.delete');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', () => {
          if (!confirmDelete('Delete this task?')) return;
          const todoDate = tfSelectedDate();
          item.classList.add('removing');
          setTimeout(() => tfDeleteTodo(todo.id, todoDate), 300);
        });
      }
    }
  });
}

function tfAddTodo() {
  const text = DOM.todoInput.value.trim();
  if (!text) {
    DOM.todoInput.focus();
    const wrapper = DOM.todoInput.closest('.input-wrapper');
    if (wrapper) {
      wrapper.style.animation = 'none';
      void wrapper.offsetHeight;
      wrapper.style.animation = 'shake 0.4s ease';
    }
    return;
  }

  const todo = {
    id: generateId(),
    text: text,
    completed: false,
    createdAt: Date.now()
  };

  tfTodos.unshift(todo);
  if (!tfSaveTodos()) {
    tfTodos = Storage.getTodos(tfSelectedDate());
    tfRender();
    return;
  }
  DOM.todoInput.value = '';
  DOM.todoInput.focus();
  tfRender();
  showToast('Task added', 'success');
}

function tfToggleTodo(id) {
  const todo = tfTodos.find(t => t.id === id);
  if (!todo) return;
  todo.completed = !todo.completed;
  if (!tfSaveTodos()) {
    tfTodos = Storage.getTodos(tfSelectedDate());
    tfRender();
    return;
  }
  if (todo.completed) {
    playCompletionSfx();
    const allDone = tfTodos.length > 0 && tfTodos.every(t => t.completed);
    if (allDone) setTimeout(play100Sfx, 250);
  }
  tfRender();
}

function tfDeleteTodo(id, date = tfSelectedDate()) {
  const targetDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const isCurrentDay = dayKey(targetDate) === dayKey(tfSelectedDate());
  const todos = isCurrentDay ? tfTodos : Storage.getTodos(targetDate);
  const nextTodos = todos.filter(t => t.id !== id);
  if (nextTodos.length === todos.length) return;

  if (!Storage.setTodos(targetDate, nextTodos)) {
    if (isCurrentDay) {
      tfTodos = Storage.getTodos(tfSelectedDate());
      tfRender();
    }
    return;
  }

  if (isCurrentDay) {
    tfTodos = nextTodos;
    tfRender();
  }
  showToast('Task removed', 'neutral');
}

function tfClearCompleted() {
  const count = tfTodos.filter(t => t.completed).length;
  if (!count) return;
  if (!confirmDelete(`Clear ${count} completed task${count !== 1 ? 's' : ''}?`)) return;
  tfTodos = tfTodos.filter(t => !t.completed);
  if (!tfSaveTodos()) {
    tfTodos = Storage.getTodos(tfSelectedDate());
    tfRender();
    return;
  }
  tfRender();
  showToast(`${count} task${count !== 1 ? 's' : ''} cleared`, 'neutral');
}

// --- RECURRING DAILY TASKS --- //
function tfRenderDailyTasks() {
  const listEl = DOM.dailyTaskList;
  if (!listEl) return;

  listEl.innerHTML = '';

  if (tfDailyTasks.length === 0) return;

  tfDailyTasks.forEach((task, index) => {
    const isEditing = tfDailyEditingId === task.id;
    const done = !!tfDailyStatus[task.id];
    const item = document.createElement('div');
    item.className = 'todo-item daily-task-item' + (done ? ' completed' : '');
    item.style.animationDelay = Math.min(index * 0.04, 0.4) + 's';
    item.dataset.id = task.id;

    if (isEditing) {
      // A brand-new, unsaved task has nothing in storage to toggle yet.
      const checkboxDisabled = task.id === tfNewDailyTaskId;
      item.innerHTML = `
        <div class="checkbox-wrapper"${checkboxDisabled ? ' title="Save the task first"' : ''}>
          <input type="checkbox" ${done ? 'checked' : ''} ${checkboxDisabled ? 'disabled' : ''} aria-label="Mark daily task complete">
          <div class="checkbox-visual"><svg viewBox="0 0 16 16"><polyline points="3.5 8 6.5 11 12.5 5"/></svg></div>
        </div>
        <input type="text" class="edit-input" value="${escapeAttr(task.text)}" maxlength="200" aria-label="Daily task text">
        <div class="todo-actions" style="opacity:1">
          <button class="action-btn save-btn" aria-label="Save daily task" title="Save"><i class="ph ph-check"></i></button>
          <button class="action-btn cancel-btn" aria-label="Cancel daily task" title="Cancel"><i class="ph ph-x"></i></button>
        </div>`;
    } else {
      item.innerHTML = `
        <div class="checkbox-wrapper">
          <input type="checkbox" ${done ? 'checked' : ''} aria-label="Mark daily task complete">
          <div class="checkbox-visual"><svg viewBox="0 0 16 16"><polyline points="3.5 8 6.5 11 12.5 5"/></svg></div>
        </div>
        <span class="todo-text">${escapeHtml(task.text)}</span>
        <div class="todo-actions">
          <button class="action-btn edit-btn" aria-label="Edit daily task" title="Edit"><i class="ph ph-pencil-simple"></i></button>
          <button class="action-btn delete" aria-label="Delete daily task" title="Delete"><i class="ph ph-trash"></i></button>
        </div>`;
    }

    listEl.appendChild(item);

    const checkbox = item.querySelector('input[type="checkbox"]');
    checkbox.addEventListener('change', () => tfToggleDailyTask(task.id));

    if (isEditing) {
      const editInput = item.querySelector('.edit-input');
      const saveBtn = item.querySelector('.save-btn');
      const cancelBtn = item.querySelector('.cancel-btn');

      requestAnimationFrame(() => {
        editInput.focus();
        editInput.setSelectionRange(editInput.value.length, editInput.value.length);
      });

      const finish = () => {
        const newText = editInput.value.trim();
        const isNew = task.id === tfNewDailyTaskId;

        if (isNew) {
          if (newText) {
            task.text = newText;
            if (!Storage.addDailyTask(task)) return;
            tfNewDailyTaskId = null;
            showToast('Daily task added', 'success');
          } else {
            tfDailyTasks = tfDailyTasks.filter(t => t.id !== task.id);
            tfNewDailyTaskId = null;
          }
        } else if (newText && newText !== task.text) {
          const saved = Storage.updateDailyTask(task.id, newText);
          if (saved) {
            task.text = newText;
            showToast('Daily task updated', 'success');
          }
        }

        tfDailyEditingId = null;
        tfRender();
      };

      const cancel = () => {
        if (task.id === tfNewDailyTaskId) {
          tfDailyTasks = tfDailyTasks.filter(t => t.id !== task.id);
          tfNewDailyTaskId = null;
        }
        if (tfDailyEditingId === task.id) tfDailyEditingId = null;
        tfRender();
      };

      // A newly added task only lives while its editor has focus.
      // If the user clicks away without saving, discard it.
      if (task.id === tfNewDailyTaskId) {
        editInput.addEventListener('blur', () => {
          setTimeout(() => {
            if (task.id !== tfNewDailyTaskId) return;
            const active = document.activeElement;
            if (active && item.contains(active)) return;
            cancel();
          }, 120);
        });
      }

      editInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(); }
        if (e.key === 'Escape') cancel();
      });

      saveBtn.addEventListener('click', finish);
      cancelBtn.addEventListener('click', cancel);
    } else {
      const editBtn = item.querySelector('.edit-btn');
      if (editBtn) editBtn.addEventListener('click', () => { tfDailyEditingId = task.id; tfRender(); });

      const deleteBtn = item.querySelector('.action-btn.delete');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', () => {
          if (!confirmDelete('Delete this daily task? It will be removed from every day.')) return;
          item.classList.add('removing');
          setTimeout(() => tfDeleteDailyTask(task.id), 300);
        });
      }
    }
  });
}

function tfStartNewDailyTask() {
  // Keep the current editor focused instead of discarding an in-progress edit
  if (tfDailyEditingId !== null) {
    const activeInput = DOM.dailyTaskList && DOM.dailyTaskList.querySelector('.edit-input');
    if (activeInput) {
      activeInput.focus();
      return;
    }
    // The editor vanished (e.g. a cross-tab sync replaced the list while
    // editing); drop the stale state so the button keeps working.
    tfDailyEditingId = null;
    tfNewDailyTaskId = null;
  }

  const task = { id: generateId(), text: '', createdAt: Date.now() };
  tfNewDailyTaskId = task.id;
  tfDailyTasks.unshift(task);
  tfDailyEditingId = task.id;
  tfRender();
}

function tfToggleDailyTask(id) {
  const next = !tfDailyStatus[id];
  if (!Storage.setDailyTaskStatus(tfSelectedDate(), id, next)) return;

  if (next) {
    tfDailyStatus[id] = true;
    playCompletionSfx();
  } else {
    delete tfDailyStatus[id];
  }
  tfRender();
}

function tfDeleteDailyTask(id) {
  if (!Storage.removeDailyTask(id)) {
    tfLoadTodos();
    tfRender();
    return;
  }

  tfDailyTasks = tfDailyTasks.filter(t => t.id !== id);
  delete tfDailyStatus[id];
  if (tfDailyEditingId === id) tfDailyEditingId = null;
  tfRender();
  showToast('Daily task removed', 'neutral');
}

// Keep the visible trigger in sync with its hidden input value (e.g. after a
// native form reset, which only restores the hidden input).
function syncCustomSelectTrigger(trigger) {
    const menuId = trigger.getAttribute('popovertarget');
    const inputId = trigger.getAttribute('data-input-id');
    const menu = menuId ? document.getElementById(menuId) : null;
    const input = inputId ? document.getElementById(inputId) : null;
    if (!menu || !input) return;

    const selected = [...menu.querySelectorAll('button[data-value]')]
        .find(btn => btn.dataset.value === input.value);
    if (selected) trigger.textContent = selected.textContent.trim();
}

function positionSelectMenuFallback(trigger, menu) {
    const supportsAnchorPositioning = typeof CSS !== 'undefined'
        && typeof CSS.supports === 'function'
        && CSS.supports('anchor-name: --a')
        && CSS.supports('position-anchor: --a');
    if (supportsAnchorPositioning) return;

    const triggerRect = trigger.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const gap = 8;
    let top = triggerRect.bottom + gap;
    if (top + menuRect.height > window.innerHeight - gap) {
        top = Math.max(gap, triggerRect.top - menuRect.height - gap);
    }
    let left = triggerRect.left;
    if (left + menuRect.width > window.innerWidth - gap) {
        left = Math.max(gap, window.innerWidth - menuRect.width - gap);
    }

    menu.style.marginTop = '0';
    menu.style.transform = 'none';
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
}

function initCustomDropdowns() {
    // 1. Accessibility for existing popovers
    document.querySelectorAll('[popovertarget]').forEach(trigger => {
        trigger.setAttribute('aria-haspopup', 'menu');
        trigger.setAttribute('aria-expanded', 'false');

        // The toggle event fires on the popover, not on its trigger.
        const menu = document.getElementById(trigger.getAttribute('popovertarget'));
        if (menu) {
            menu.addEventListener('toggle', (e) => {
                const isOpen = e.newState === 'open';
                trigger.setAttribute('aria-expanded', isOpen);
                if (isOpen) positionSelectMenuFallback(trigger, menu);
            });
        }
    });

    // 2. Selection Logic
    document.querySelectorAll('.select-menu').forEach(menu => {
        menu.addEventListener('click', (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;
            
            const trigger = document.querySelector(`[popovertarget="${menu.id}"]`);
            const input = document.getElementById(trigger.getAttribute('data-input-id'));
            
            if (input) {
                input.value = btn.dataset.value;
                trigger.textContent = btn.textContent.trim();
                menu.hidePopover();
            }
        });
    });

    // 3. Native form reset restores the hidden input but not the trigger text.
    // Sync after the reset has actually run.
    document.querySelectorAll('form').forEach(form => {
        if (!form.querySelector('[popovertarget]')) return;
        form.addEventListener('reset', () => {
            setTimeout(() => {
                form.querySelectorAll('[popovertarget]').forEach(syncCustomSelectTrigger);
            }, 0);
        });
    });
}

// Bind once; initTaskflow() used to call this a second time, duplicating handlers.
initCustomDropdowns();

// --- INITIALIZATION --- //
function initTaskflow() {
  const now = new Date();
  tfSelectedYear = now.getFullYear();
  tfSelectedMonth = now.getMonth();
  tfSelectedDay = now.getDate();

  tfUpdateDateDisplay();
  tfLoadTodos();
  tfRender();
}

if (DOM.addBtn) DOM.addBtn.addEventListener('click', tfAddTodo);
if (DOM.todoInput) DOM.todoInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') tfAddTodo(); });
if (DOM.clearCompletedBtn) DOM.clearCompletedBtn.addEventListener('click', tfClearCompleted);
if (DOM.dailyTaskAddBtn) DOM.dailyTaskAddBtn.addEventListener('click', tfStartNewDailyTask);

const prevDayEl = document.getElementById('prevDay');
const nextDayEl = document.getElementById('nextDay');
if (prevDayEl) prevDayEl.addEventListener('click', () => tfNavigateDay(-1));
if (nextDayEl) nextDayEl.addEventListener('click', () => tfNavigateDay(1));
if (DOM.todayChip) DOM.todayChip.addEventListener('click', tfGoToToday);

DOM.filterTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    DOM.filterTabs.forEach((t) => { t.classList.remove('active'); t.setAttribute('aria-selected', 'false'); });
    tab.classList.add('active');
    tab.setAttribute('aria-selected', 'true');
    tfCurrentFilter = tab.dataset.filter;
    tfRender();
  });
});

initTaskflow();

// TASKSET LOGIC (GLOBAL TODOS, CLOCK, ZEN)

let tsTodos = [];
let tsEditingId = null;
let isZenMode = false;

// --- Tab Switching ---
function tsSwitchTab(tabName) {
  if (tabName === 'daily') {
    DOM.tabDailyFlow.classList.add('active');
    DOM.tabDailyFlow.setAttribute('aria-selected', 'true');
    DOM.tabTaskset.classList.remove('active');
    DOM.tabTaskset.setAttribute('aria-selected', 'false');
    DOM.dailyFlowContainer.style.display = 'block';
    DOM.tasksetContainer.style.display = 'none';
  } else {
    DOM.tabTaskset.classList.add('active');
    DOM.tabTaskset.setAttribute('aria-selected', 'true');
    DOM.tabDailyFlow.classList.remove('active');
    DOM.tabDailyFlow.setAttribute('aria-selected', 'false');
    DOM.tasksetContainer.style.display = 'block';
    DOM.dailyFlowContainer.style.display = 'none';
    tsRender();
  }
}

DOM.tabDailyFlow.addEventListener('click', () => tsSwitchTab('daily'));
DOM.tabTaskset.addEventListener('click', () => tsSwitchTab('taskset'));

// --- Clock ---
function tsUpdateClock() {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  if (DOM.tasksetClockDisplay) {
    DOM.tasksetClockDisplay.textContent = `${hours}:${minutes}:${seconds}`;
  }
}

let clockInterval = setInterval(tsUpdateClock, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearInterval(clockInterval);
  } else {
    clearInterval(clockInterval); // Clear any existing interval just to be safe.
    tsUpdateClock();
    clockInterval = setInterval(tsUpdateClock, 1000);
  }
});

// --- Zen Mode ---
function tsToggleZenMode() {
  isZenMode = !isZenMode;
  if (isZenMode) {
    document.body.classList.add('zen-mode');
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {
        console.log("Fullscreen request denied");
      });
    }
  } else {
    document.body.classList.remove('zen-mode');
    if (document.exitFullscreen && document.fullscreenElement) {
      document.exitFullscreen();
    }
  }
}

if (DOM.tasksetClockSection) {
  DOM.tasksetClockSection.addEventListener('click', tsToggleZenMode);
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isZenMode && !isModalOpen()) {
    tsToggleZenMode();
  }
});

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && isZenMode) {
    isZenMode = false;
    document.body.classList.remove('zen-mode');
  }
});

// --- Global Todo / Kanban Logic ---
function tsLoadTodos() { tsTodos = Storage.getGlobalTodos(); }
function tsSaveTodos() { return Storage.setGlobalTodos(tsTodos); }

function tsRender() {
  const todoItems = tsTodos.filter(t => t.status === 'todo');
  const doingItems = tsTodos.filter(t => t.status === 'doing');
  const doneItems = tsTodos.filter(t => t.status === 'done');
  const total = tsTodos.length;
  const doneCount = doneItems.length;

  if (total > 0) {
    DOM.globalStatsBar.style.display = 'flex';
    DOM.globalProgressSection.style.display = 'block';
    DOM.globalActiveCount.textContent = (todoItems.length + doingItems.length);
    const pct = Math.round((doneCount / total) * 100);
    DOM.globalProgressFill.style.width = pct + '%';
    DOM.globalProgressPct.textContent = pct + '%';
  } else {
    DOM.globalStatsBar.style.display = 'none';
    DOM.globalProgressSection.style.display = 'none';
  }

  DOM.globalClearCompletedBtn.style.display = doneCount > 0 ? 'inline-flex' : 'none';

  DOM.kanbanTodoCount.textContent = todoItems.length;
  DOM.kanbanDoingCount.textContent = doingItems.length;
  DOM.kanbanDoneCount.textContent = doneItems.length;

  const renderList = (listEl, items, status) => {
    listEl.innerHTML = '';
    if (items.length === 0) {
      let emptyMsg, emptyTitle, emptyIcon;
      if (status === 'todo') {
        emptyTitle = 'No todo tasks'; emptyMsg = 'Add tasks to get started.'; emptyIcon = 'ph ph-clipboard-text';
      } else if (status === 'doing') {
        emptyTitle = 'Nothing in progress'; emptyMsg = 'Drag tasks here when working on them.'; emptyIcon = 'ph ph-spinner';
      } else {
        emptyTitle = 'Nothing completed'; emptyMsg = 'Drag tasks here when done.'; emptyIcon = 'ph ph-check-circle';
      }
      listEl.innerHTML = `<div class="empty-state" style="padding: 1.5rem 1rem;"><div class="empty-icon" style="font-size:1.5rem"><i class="${emptyIcon}"></i></div><p class="empty-title" style="font-size:0.9rem">${escapeHtml(emptyTitle)}</p><p class="empty-desc" style="font-size:0.8rem">${escapeHtml(emptyMsg)}</p></div>`;
      return;
    }

    items.forEach((todo, index) => {
      const item = document.createElement('div');
      item.className = 'todo-item kanban-item' + (status === 'done' ? ' completed' : '');
      item.dataset.id = todo.id;
      item.draggable = true;

      if (tsEditingId === todo.id) {
        item.innerHTML = `
          <input type="text" class="edit-input" value="${escapeAttr(todo.text)}" maxlength="200" aria-label="Edit global task">
          <div class="todo-actions" style="opacity:1">
            <button class="action-btn save-btn" aria-label="Save edit" title="Save"><i class="ph ph-check"></i></button>
            <button class="action-btn cancel-btn" aria-label="Cancel edit" title="Cancel"><i class="ph ph-x"></i></button>
          </div>`;
      } else {
        item.innerHTML = `
          <div class="drag-handle" title="Drag to move"><i class="ph ph-dots-six-vertical"></i></div>
          <span class="todo-text">${escapeHtml(todo.text)}</span>
          <div class="todo-actions">
            <button class="action-btn edit-btn" aria-label="Edit task" title="Edit"><i class="ph ph-pencil-simple"></i></button>
            <button class="action-btn delete" aria-label="Delete task" title="Delete"><i class="ph ph-trash"></i></button>
          </div>`;
      }

      listEl.appendChild(item);

      item.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', todo.id);
        item.classList.add('dragging');
      });

      item.addEventListener('dragend', () => {
        item.classList.remove('dragging');
        document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drag-over'));
      });

      // Touch Drag and Drop Support
      let touchGhost = null;
      let startX = 0, startY = 0;
      let touchActive = false;
      let ignoreTouch = false;

      const cleanupTouchDrag = () => {
        item.classList.remove('dragging');
        document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drag-over'));
        if (touchGhost) {
          touchGhost.remove();
          touchGhost = null;
        }
      };

      item.addEventListener('touchstart', (e) => {
        // Interactive controls should receive normal taps/scrolls, never drag.
        if (e.target.closest('.todo-actions') || e.target.closest('input')) {
          ignoreTouch = true;
          touchActive = false;
          return;
        }
        ignoreTouch = false;
        const touch = e.touches[0];
        if (!touch) {
          touchActive = false;
          return;
        }
        touchActive = true;
        startX = touch.clientX;
        startY = touch.clientY;
      }, { passive: true });

      item.addEventListener('touchmove', (e) => {
        if (ignoreTouch || !touchActive) return;
        const touch = e.touches[0];
        if (!touch) return;
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;

        if (!touchGhost && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
          item.classList.add('dragging');
          touchGhost = item.cloneNode(true);
          touchGhost.style.position = 'fixed';
          touchGhost.style.zIndex = '9999';
          touchGhost.style.pointerEvents = 'none';
          touchGhost.style.opacity = '0.85';
          touchGhost.style.width = item.offsetWidth + 'px';
          document.body.appendChild(touchGhost);
        }

        if (touchGhost) {
          e.preventDefault();
          touchGhost.style.left = (touch.clientX - touchGhost.offsetWidth / 2) + 'px';
          touchGhost.style.top = (touch.clientY - 30) + 'px';

          document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drag-over'));
          const elemBelow = document.elementFromPoint(touch.clientX, touch.clientY);
          const colBelow = elemBelow ? elemBelow.closest('.kanban-column') : null;
          if (colBelow) {
            colBelow.classList.add('drag-over');
          }
        }
      }, { passive: false });

      item.addEventListener('touchend', (e) => {
        const ignored = ignoreTouch;
        ignoreTouch = false;
        touchActive = false;

        if (ignored) {
          cleanupTouchDrag();
          return;
        }

        item.classList.remove('dragging');
        document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drag-over'));

        if (touchGhost) {
          const touch = e.changedTouches[0];
          const elemBelow = document.elementFromPoint(touch.clientX, touch.clientY);
          const colBelow = elemBelow ? elemBelow.closest('.kanban-column') : null;

          if (colBelow) {
            const dropzone = colBelow.querySelector('.kanban-dropzone');
            const newStatus = dropzone ? dropzone.dataset.status : null;
            if (newStatus) {
              const draggedIndex = tsTodos.findIndex(t => t.id === todo.id);
              if (draggedIndex !== -1) {
                const [draggedTodo] = tsTodos.splice(draggedIndex, 1);
                const oldStatus = draggedTodo.status;
                draggedTodo.status = newStatus;

                const targetItemEl = elemBelow ? elemBelow.closest('.todo-item') : null;
                if (targetItemEl && targetItemEl.dataset.id !== todo.id) {
                  const targetId = targetItemEl.dataset.id;
                  const targetIndex = tsTodos.findIndex(t => t.id === targetId);
                  if (targetIndex !== -1) {
                    tsTodos.splice(targetIndex, 0, draggedTodo);
                  } else {
                    tsTodos.push(draggedTodo);
                  }
                } else {
                  tsTodos.push(draggedTodo);
                }

                if (!tsSaveTodos()) {
                  tsLoadTodos();
                  tsRender();
                } else {
                  if (newStatus === 'done' && oldStatus !== 'done') {
                    playCompletionSfx();
                    showToast('Task completed & reordered', 'success');
                  } else {
                    showToast('Task reordered', 'success');
                  }
                  tsRender();
                }
              }
            }
          }

          touchGhost.remove();
          touchGhost = null;
        }
      });

      item.addEventListener('touchcancel', () => {
        ignoreTouch = false;
        touchActive = false;
        cleanupTouchDrag();
      });

      if (tsEditingId === todo.id) {
        const editInput = item.querySelector('.edit-input');
        const saveBtn = item.querySelector('.save-btn');
        const cancelBtn = item.querySelector('.cancel-btn');

        requestAnimationFrame(() => {
          editInput.focus();
          editInput.setSelectionRange(editInput.value.length, editInput.value.length);
        });

        const save = () => {
          const newText = editInput.value.trim();
          if (newText && newText !== todo.text) {
            const t = tsTodos.find(x => x.id === todo.id);
            if (t) t.text = newText;
            if (!tsSaveTodos()) {
              tsEditingId = null;
              tsLoadTodos();
              tsRender();
              return;
            }
            showToast('Global task updated', 'success');
          }
          tsEditingId = null;
          tsRender();
        };

        editInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); save(); }
          if (e.key === 'Escape') { tsEditingId = null; tsRender(); }
        });

        saveBtn.addEventListener('click', save);
        cancelBtn.addEventListener('click', () => { tsEditingId = null; tsRender(); });
      } else {
        const editBtn = item.querySelector('.edit-btn');
        if (editBtn) editBtn.addEventListener('click', () => { tsEditingId = todo.id; tsRender(); });

        const deleteBtn = item.querySelector('.action-btn.delete');
        if (deleteBtn) {
          deleteBtn.addEventListener('click', () => {
            if (!confirmDelete('Delete this global task?')) return;
            item.classList.add('removing');
            setTimeout(() => tsDeleteTodo(todo.id), 300);
          });
        }
      }
    });
  };

  renderList(DOM.kanbanTodoList, todoItems, 'todo');
  renderList(DOM.kanbanDoingList, doingItems, 'doing');
  renderList(DOM.kanbanDoneList, doneItems, 'done');
}

function tsAddTodo() {
  const text = DOM.globalTodoInput.value.trim();
  if (!text) {
    DOM.globalTodoInput.focus();
    return;
  }

  const todo = {
    id: generateId(),
    text: text,
    status: 'todo',
    createdAt: Date.now()
  };

  tsTodos.unshift(todo);
  if (!tsSaveTodos()) {
    tsLoadTodos();
    tsRender();
    return;
  }
  DOM.globalTodoInput.value = '';
  DOM.globalTodoInput.focus();
  tsRender();
  showToast('Global task added', 'success');
}

function tsDeleteTodo(id) {
  tsTodos = tsTodos.filter(t => t.id !== id);
  if (!tsSaveTodos()) {
    tsLoadTodos();
    tsRender();
    return;
  }
  tsRender();
  showToast('Global task removed', 'neutral');
}

function tsClearDone() {
  const count = tsTodos.filter(t => t.status === 'done').length;
  if (!count) return;
  if (!confirmDelete(`Clear ${count} completed task${count !== 1 ? 's' : ''}?`)) return;
  tsTodos = tsTodos.filter(t => t.status !== 'done');
  if (!tsSaveTodos()) {
    tsLoadTodos();
    tsRender();
    return;
  }
  tsRender();
  showToast(`${count} completed task${count !== 1 ? 's' : ''} cleared`, 'neutral');
}

// --- Initialization ---
function initTaskset() {
  tsLoadTodos();
  
  if (DOM.globalAddBtn) DOM.globalAddBtn.addEventListener('click', tsAddTodo);
  if (DOM.globalTodoInput) DOM.globalTodoInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') tsAddTodo(); });
  if (DOM.globalClearCompletedBtn) DOM.globalClearCompletedBtn.addEventListener('click', tsClearDone);

  const kanbanBoard = document.getElementById('kanbanBoard');
  const prevBtn = document.querySelector('.kanban-prev-btn');
  const nextBtn = document.querySelector('.kanban-next-btn');

  if (kanbanBoard && prevBtn && nextBtn) {
    prevBtn.addEventListener('click', () => {
      const colWidth = kanbanBoard.querySelector('.kanban-column')?.offsetWidth || 320;
      kanbanBoard.scrollBy({ left: -(colWidth + 24), behavior: 'smooth' });
    });
    nextBtn.addEventListener('click', () => {
      const colWidth = kanbanBoard.querySelector('.kanban-column')?.offsetWidth || 320;
      kanbanBoard.scrollBy({ left: colWidth + 24, behavior: 'smooth' });
    });

    kanbanBoard.addEventListener('dragover', (e) => {
      e.preventDefault();
      const rect = kanbanBoard.getBoundingClientRect();
      const threshold = 60;
      const speed = 10;
      if (e.clientX - rect.left < threshold) {
        kanbanBoard.scrollLeft -= speed;
      } else if (rect.right - e.clientX < threshold) {
        kanbanBoard.scrollLeft += speed;
      }
    });
  }

  const dropzones = [DOM.kanbanTodoList, DOM.kanbanDoingList, DOM.kanbanDoneList];
  dropzones.forEach(zone => {
    const column = zone.closest('.kanban-column');
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (column) column.classList.add('drag-over');
    });
    zone.addEventListener('dragleave', (e) => {
      if (!zone.contains(e.relatedTarget)) {
        if (column) column.classList.remove('drag-over');
      }
    });
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      if (column) column.classList.remove('drag-over');
      const id = e.dataTransfer.getData('text/plain');
      const newStatus = zone.dataset.status;
      if (!id || !newStatus) return;

      const draggedIndex = tsTodos.findIndex(t => t.id === id);
      if (draggedIndex === -1) return;

      const [draggedTodo] = tsTodos.splice(draggedIndex, 1);
      const oldStatus = draggedTodo.status;
      draggedTodo.status = newStatus;

      const targetItemEl = e.target.closest('.todo-item');
      if (targetItemEl && targetItemEl.dataset.id !== id) {
        const targetId = targetItemEl.dataset.id;
        const targetIndex = tsTodos.findIndex(t => t.id === targetId);
        if (targetIndex !== -1) {
          tsTodos.splice(targetIndex, 0, draggedTodo);
        } else {
          tsTodos.push(draggedTodo);
        }
      } else {
        tsTodos.push(draggedTodo);
      }

      if (!tsSaveTodos()) {
        tsLoadTodos();
        tsRender();
        return;
      }

      if (newStatus === 'done' && oldStatus !== 'done') {
        playCompletionSfx();
        showToast('Task completed & reordered', 'success');
      } else {
        showToast('Task reordered', 'success');
      }

      tsRender();
    });
  });
}

initTaskset();



// GLOBAL SEARCH (inspired by fuzzel!)


const GlobalSearch = {
  isOpen: false,
  selectedIndex: 0,
  currentResults: [],

  init() {
    // Bind events to the elements from the central DOM object
    DOM.gsInput.addEventListener('input', () => this.handleInput());
    DOM.gsInput.addEventListener('keydown', (e) => this.handleKeydown(e));
    DOM.gsOverlay.addEventListener('click', (e) => {
      if (e.target === DOM.gsOverlay) this.close();
    });

    // Document-level handling so Escape and Tab keep working even if focus
    // leaves the search input.
    document.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      }

      if (e.key !== 'Tab') return;

      const focusables = [...DOM.gsOverlay.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )].filter(el => el.offsetParent !== null);

      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (!DOM.gsOverlay.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  },

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    DOM.gsOverlay.classList.add('active');
    DOM.gsOverlay.setAttribute('aria-hidden', 'false');
    const layout = document.querySelector('.layout');
    if (layout) layout.inert = true;
    DOM.gsInput.value = '';
    this.selectedIndex = 0;
    this.currentResults = [];
    this.resetModeBadge();
    this.renderResults();
    
    requestAnimationFrame(() => {
      setTimeout(() => {
        DOM.gsInput.focus({ preventScroll: true });
      }, 20);
    });
  },

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    DOM.gsOverlay.classList.remove('active');
    DOM.gsOverlay.setAttribute('aria-hidden', 'true');
    const layout = document.querySelector('.layout');
    if (layout) layout.inert = false;
    DOM.gsInput.blur();
  },

  toggle() {
    this.isOpen ? this.close() : this.open();
  },

  resetModeBadge() {
    DOM.gsModeBadge.textContent = '';
    DOM.gsModeBadge.style.background = '';
    DOM.gsModeBadge.style.color = '';
    DOM.gsModeBadge.classList.remove('active');
  },

  // --- Fuzzy match: substring or subsequence ---
  fuzzyMatch(haystack, needle) {
    if (!needle) return true;
    if (haystack.includes(needle)) return true;
    let ni = 0;
    for (let i = 0; i < haystack.length && ni < needle.length; i++) {
      if (haystack[i] === needle[ni]) ni++;
    }
    return ni === needle.length;
  },

  // --- Highlight the matched portion of text ---
  highlight(text, query) {
    if (!query) return escapeHtml(text);
    const lower = text.toLowerCase();
    const idx = lower.indexOf(query.toLowerCase());
    if (idx === -1) return escapeHtml(text);
    return escapeHtml(text.substring(0, idx)) +
      '<mark style="background:rgba(139,92,246,.3);color:inherit;border-radius:2px;padding:0 1px">' +
      escapeHtml(text.substring(idx, idx + query.length)) +
      '</mark>' +
      escapeHtml(text.substring(idx + query.length));
  },

  handleInput() {
    const raw = DOM.gsInput.value.trim();
    const query = raw.toLowerCase();

    // Clearing the field returns to the empty hint instead of matching
    // everything (fuzzyMatch("", ...) would otherwise return true).
    if (!raw) {
      this.currentResults = [];
      this.selectedIndex = 0;
      this.resetModeBadge();
      this.renderResults();
      return;
    }

    // Parse bangs: !t --> tasks only, !e --> errors only
    let mode = 'all';
    let searchText = query;

    const bangMatch = query.match(/^!(t|e)\s*(.*)/);
    if (bangMatch) {
      mode = bangMatch[1] === 't' ? 'tasks' : 'errors';
      searchText = bangMatch[2];
    }

    // Update mode badge
    this.resetModeBadge();
    if (mode === 'tasks') {
      DOM.gsModeBadge.textContent = 'Tasks';
      DOM.gsModeBadge.style.background = 'rgba(139,92,246,.15)';
      DOM.gsModeBadge.style.color = 'rgb(139,92,246)';
      DOM.gsModeBadge.classList.add('active');
    } else if (mode === 'errors') {
      DOM.gsModeBadge.textContent = 'Errors';
      DOM.gsModeBadge.style.background = 'rgba(244,63,94,.15)';
      DOM.gsModeBadge.style.color = 'rgb(244,63,94)';
      DOM.gsModeBadge.classList.add('active');
    }

    const needle = searchText.toLowerCase();
    const results = [];

    // -- Search Tasks (daily + global) --
    if (mode === 'all' || mode === 'tasks') {
      // Global todos
      const globalTodos = Storage.getGlobalTodos();
      for (const todo of globalTodos) {
        if (this.fuzzyMatch(todo.text.toLowerCase(), needle)) {
          const statusLabel = todo.status === 'done' ? ' · ✓ Done' : todo.status === 'doing' ? ' · In Progress' : ' · Todo';
          results.push({
            type: 'task',
            title: todo.text,
            subtitle: 'Global Task' + statusLabel,
            icon: todo.status === 'done' ? 'ph-fill ph-check-circle' : todo.status === 'doing' ? 'ph ph-spinner' : 'ph ph-list-checks',
            color: 'rgb(139,92,246)',
            searchText,
            action: () => {
              switchSection('taskflow');
              tsSwitchTab('taskset');
            }
          });
        }
      }

      // Daily todos across ALL days
      const days = Storage.read().tracker.days;
      for (const [dKey, day] of Object.entries(days)) {
        if (!isValidDayKey(dKey) || !Array.isArray(day.todos)) continue;
        const dateObj = toLocalDate(dKey);
        if (!dateObj) continue;
        const y = dateObj.getFullYear(), m = dateObj.getMonth(), d = dateObj.getDate();
        const dateLabel = dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        const isToday = dayKey(new Date()) === dKey;

        for (const todo of day.todos) {
          if (this.fuzzyMatch(todo.text.toLowerCase(), needle)) {
            results.push({
              type: 'task',
              title: todo.text,
              subtitle: (isToday ? 'Today · ' : dateLabel + ' · ') + 'Daily Task' +
                        (todo.completed ? ' · ✓ Completed' : ''),
              icon: todo.completed ? 'ph-fill ph-check-circle' : 'ph ph-clipboard-text',
              color: 'rgb(59,130,246)',
              searchText,
              action: () => {
                tfSelectedYear = y;
                tfSelectedMonth = m;
                tfSelectedDay = d;
                switchSection('taskflow');
                tsSwitchTab('daily');
                tfSwitchDay();
              }
            });
          }
        }
      }
    }

    // -- Search Chapters --
    if (mode === 'all' || mode === 'errors') {
      const errors = Storage.getErrors();
      const uniqueChapters = [...new Set(errors.map(e => e.chapter))];
      
      for (const chapter of uniqueChapters) {
        // Match substrings/subsequences first so partial queries work, then
        // fall back to a small edit distance for typos in short queries.
        if (this.fuzzyMatch(chapter.toLowerCase(), needle) || getLevenshteinDistance(chapter, needle) <= 3) {
          const chapterErrors = errors
            .filter(e => e.chapter === chapter)
            .sort((a, b) => new Date(b.date) - new Date(a.date));
          const latestError = chapterErrors[0];
          
          results.push({
            type: 'chapter',
            title: chapter,
            subtitle: `${chapterErrors.length} error${chapterErrors.length !== 1 ? 's' : ''}`,
            icon: 'ph-fill ph-book-bookmark',
            color: 'rgb(107, 107, 107)',
            searchText,
            action: () => {
              switchSection('errors');
              errFilterSubject = 'all';
              errFilterType = 'all';
              syncErrorFilterTabs();
              renderErrorLog();
              
              setTimeout(() => {
                const card = document.querySelector('[data-error-id="' + latestError.id + '"]');
                if (card) {
                  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  card.style.transition = 'box-shadow .3s ease';
                  card.style.boxShadow = '0 0 0 2px rgb(107, 107, 107)';
                  setTimeout(() => { card.style.boxShadow = ''; }, 2000);
                }
              }, 350);
            }
          });
        }
      }
    }

    // -- Search Errors --
    if (mode === 'all' || mode === 'errors') {
      const errors = Storage.getErrors().sort((a, b) => new Date(b.date) - new Date(a.date));
      for (const err of errors) {
        const haystack = (err.chapter + ' ' + err.errorType + ' ' + err.takeaway).toLowerCase();
        if (this.fuzzyMatch(haystack, needle)) {
          const subj = subjectByKey(err.subject);
          const dateObj = new Date(err.date);
          const dateLabel = dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
          results.push({
            type: 'error',
            title: err.chapter,
            subtitle: subj.name + ' · ' + err.errorType + ' · ' + dateLabel,
            icon: `ph-fill ${subj.icon}`,
            color: subj.color,
            searchText,
            action: () => {
              switchSection('errors');
              errFilterSubject = 'all';
              errFilterType = 'all';
              syncErrorFilterTabs();
              renderErrorLog();
              
              setTimeout(() => {
                const card = document.querySelector('[data-error-id="' + err.id + '"]');
                if (card) {
                  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  card.style.transition = 'box-shadow .3s ease';
                  card.style.boxShadow = '0 0 0 2px ' + subj.color;
                  setTimeout(() => { card.style.boxShadow = ''; }, 2000);
                }
              }, 350);
            }
          });
        }
      }
    }

    this.currentResults = results.slice(0, 50);
    this.selectedIndex = 0;
    this.renderResults();
  },

  renderResults() {
    DOM.gsResults.innerHTML = '';

    if (this.currentResults.length === 0) {
      const query = DOM.gsInput.value.trim();
      if (!query) {
        DOM.gsResults.innerHTML = `
          <div class="gs-empty">
            <i class="ph ph-magnifying-glass"></i>
            <p>Search across all your tasks and error logs</p>
            <div class="gs-empty-hints">
              <span class="gs-hint">!t tasks only</span>
              <span class="gs-hint">!e errors only</span>
            </div>
          </div>`;
      } else {
        DOM.gsResults.innerHTML = `
          <div class="gs-empty">
            <i class="ph ph-binoculars"></i>
            <p>No results for "${escapeHtml(query)}"</p>
          </div>`;
      }
      return;
    }

    // Group results by type when in "all" mode
    const tasks = this.currentResults.filter(r => r.type === 'task');
    const errors = this.currentResults.filter(r => r.type === 'error');
    const chapters = this.currentResults.filter(r => r.type === 'chapter');
    const showHeaders = (tasks.length > 0 && errors.length > 0) || (tasks.length > 0 && chapters.length > 0) || (errors.length > 0 && chapters.length > 0);

    let globalIndex = 0;

    const renderItem = (result) => {
      const item = document.createElement('div');
      item.className = 'gs-item' + (globalIndex === this.selectedIndex ? ' selected' : '');
      item.dataset.index = globalIndex;
      item.innerHTML = `
        <div class="gs-item-icon" style="background:${colorWithAlpha(result.color, 0.13)};color:${result.color}">
          <i class="${result.icon}"></i>
        </div>
        <div class="gs-item-info">
          <div class="gs-item-title">${this.highlight(result.title, result.searchText)}</div>
          <div class="gs-item-subtitle">${escapeHtml(result.subtitle)}</div>
        </div>
        <div class="gs-item-badge">${result.type === 'task' ? 'Task' : result.type === 'chapter' ? 'Chapter' : 'Error'}</div>
      `;
      item.addEventListener('click', () => {
        this.selectedIndex = parseInt(item.dataset.index);
        this.selectResult();
      });
      item.addEventListener('mouseenter', () => {
        this.selectedIndex = parseInt(item.dataset.index);
        this.updateSelectionVisual();
      });
      DOM.gsResults.appendChild(item);
      globalIndex++;
    };

    if (showHeaders && tasks.length > 0) {
      const hdr = document.createElement('div');
      hdr.className = 'gs-section-header';
      hdr.textContent = 'Tasks · ' + tasks.length;
      DOM.gsResults.appendChild(hdr);
    }
    tasks.forEach(renderItem);

    if (showHeaders && chapters.length > 0) {
      const hdr = document.createElement('div');
      hdr.className = 'gs-section-header';
      hdr.textContent = 'Chapters · ' + chapters.length;
      DOM.gsResults.appendChild(hdr);
    }
    chapters.forEach(renderItem);

    if (showHeaders && errors.length > 0) {
      const hdr = document.createElement('div');
      hdr.className = 'gs-section-header';
      hdr.textContent = 'Errors · ' + errors.length;
      DOM.gsResults.appendChild(hdr);
    }
    errors.forEach(renderItem);

    this.updateSelectionVisual();
  },

  updateSelectionVisual() {
    const items = DOM.gsResults.querySelectorAll('.gs-item');
    items.forEach((item, i) => {
      item.classList.toggle('selected', i === this.selectedIndex);
    });
    if (items[this.selectedIndex]) {
      items[this.selectedIndex].scrollIntoView({ block: 'nearest' });
    }
  },

  handleKeydown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (this.currentResults.length === 0) return;
      this.selectedIndex = (this.selectedIndex + 1) % this.currentResults.length;
      this.updateSelectionVisual();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (this.currentResults.length === 0) return;
      this.selectedIndex = (this.selectedIndex - 1 + this.currentResults.length) % this.currentResults.length;
      this.updateSelectionVisual();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.selectResult();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }
  },

  selectResult() {
    const result = this.currentResults[this.selectedIndex];
    if (!result) return;
    this.close();
    if (typeof result.action === 'function') {
      result.action();
    }
  }
};

// Initialize
GlobalSearch.init();

// Ctrl+K / Cmd+K shortcut
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    // The PDF preview owns the keyboard while it is open, so don't open
    // Global Search on top of it.
    if (DOM.pdfOverlay && DOM.pdfOverlay.classList.contains('open')) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation(); // Prevents browser from stealing focus after executing
    GlobalSearch.toggle();
  }
});

window.addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY) return;

  // Invalidate the cache and re-read storage before refreshing any UI, so
  // Global Search sees the data another tab just wrote.
  Storage._cache = null;
  Storage.read();

  if (GlobalSearch.isOpen) {
    GlobalSearch.handleInput();
  }

  // Update notes from other tab only if the user is not actively editing
  if (!saveNotesDebounced.isPending()) {
    DOM.notesInput.value = Storage.getNotes();
    DOM.notesSaveIndicator.textContent = 'All changes saved';
    DOM.notesSaveIndicator.classList.remove('saving');
    updateNotesCount();
    renderNotesMarkdown();
  }

  // Reload todos for both task lists so they reflect cross-tab changes
  tfLoadTodos();
  tsLoadTodos();

  // Re-render everything
  renderDaysTill();
  renderAll();
  tfRender();
  tsRender();
});


// SAVE BEFORE CLOSING
function flushBeforeClose() {
  // Flush any pending debounced note save immediately
  if (typeof saveNotesDebounced.flush === 'function') {
    saveNotesDebounced.flush();
  }

  if (DOM.notesInput && DOM.notesInput.value !== Storage.getNotes()) {
    Storage.setNotes(DOM.notesInput.value);
  }
}

window.addEventListener('beforeunload', flushBeforeClose);
window.addEventListener('pagehide', flushBeforeClose);
