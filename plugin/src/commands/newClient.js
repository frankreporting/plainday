import { plainday } from "../host.js";

export default class NewClient {
    // The command New client (OBS-368): asks for a name, and which client folder when there's more than one, makes
    // the client's note there, tagged `client`, with what an invoice reads from it, runs the Clients template if
    // there is one, and opens the note (ProjectNotes.create).
    async invoke() {
        await plainday.ProjectNotes.create("client");
    }
}
