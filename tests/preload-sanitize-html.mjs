// Preload htmlparser2 (ESM) before Playwright registers its module loader hooks.
// On Node 22, sanitize-html's synchronous require('htmlparser2') fails inside Playwright's
// hook with ERR_VM_MODULE_LINK_FAILURE ("request for './Parser.js' is not in cache").
import 'htmlparser2';
import 'sanitize-html';
