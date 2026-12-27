(function () {
  'use strict';
  var K = window.Kilo;
  function boot() {
    K.init();
    window.KiloApp = {
      handleBack: function () { return K.handleBack(); },
      onResume: function () { K.onResume(); }
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
