// Plainday's startup scripts: the classes in this folder, which start with Plainday and act on their
// own (listeners, editor features, the startup report). Plainday makes one instance of every class
// in CLASSES (plugin/src/main.js) and, once the layout is ready, runs the invoke() of each one in
// STARTUP, one after the other, in that order. CI checks that this folder holds exactly the classes
// STARTUP names, each listed in CLASSES (.github/ci/checkScripts.mjs).
import CalendarSchedule from "./calendarSchedule.js";
import CheckOff from "./checkOff.js";
import FinishLinkedLogs from "./finishLinkedLogs.js";
import FinishPeriodicNotes from "./finishPeriodicNotes.js";
import InvoicePrint from "./invoicePrint.js";
import ListCursor from "./listCursor.js";
import MoveToProjectMenu from "./moveToProjectMenu.js";
import NewNoteGuard from "./newNoteGuard.js";
import RefoldOnOpen from "./refoldOnOpen.js";
import SyncArea from "./syncArea.js";
import SyncProjectName from "./syncProjectName.js";
import TaskMarkers from "./taskMarkers.js";
import TimeReportOnStartup from "./timeReportOnStartup.js";
import TrailingLinks from "./trailingLinks.js";
import Undo from "./undo.js";

export const CLASSES = {
    CalendarSchedule, CheckOff, FinishLinkedLogs, FinishPeriodicNotes, InvoicePrint, ListCursor, MoveToProjectMenu, NewNoteGuard, RefoldOnOpen, SyncArea, SyncProjectName, TaskMarkers, TimeReportOnStartup, TrailingLinks, Undo,
};

// Run once the layout is ready, one after the other, in this order
export const STARTUP = [
    // First, so the notes open with their markers drawn
    "TaskMarkers",
    "NewNoteGuard",
    "FinishPeriodicNotes",
    "FinishLinkedLogs",
    "SyncArea",
    "SyncProjectName",
    "RefoldOnOpen",
    "MoveToProjectMenu",
    "TrailingLinks",
    "InvoicePrint",
    "ListCursor",
    // Before CheckOff, which asks it whether an edit is a command's step (OBS-390)
    "Undo",
    "CheckOff",
    "TimeReportOnStartup",
    // Last: its first sync is 15 seconds away (OBS-276)
    "CalendarSchedule",
];
