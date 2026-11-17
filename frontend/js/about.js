'use strict';

/**
 * «Сайт туралы» беті — тек сессия қорғанысы мен тілді қосады.
 * Барлық мәтін data-i18n арқылы статикалық түрде ауысады.
 */

(function () {
  (async function boot() {
    const session = await Shell.init('about');
    if (!session) return;

    // тіл ауысқанда статикалық мәтіндер I18n.apply() арқылы жаңарады,
    // Shell.applyLanguage() соны өзі шақырады.
  })();
})();
