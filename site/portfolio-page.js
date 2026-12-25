// portfolio-page.js: the old Portfolio address, moved out of portfolio.html
// so the page runs no inline script (its content security policy allows none).
// Take a study's address along: the part after the # names it.
window.location.replace('./studies.html' + window.location.hash);
