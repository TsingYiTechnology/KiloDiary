(function () {
  'use strict';
  var K = window.Kilo;
  function boot() {
    K.init();
    if (K.IS_CLEAN && !K.state.setupDone) {
      window.setTimeout(function () {
        if (!K.ui.recordOpen && !K.ui.profileOpen && !K.ui.confirmOpen) K.openProfileSheet();
      }, 320);
    }
    window.KiloApp = {
      handleBack: function () { return K.handleBack(); },
      onResume: function () { K.onResume(); }
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
