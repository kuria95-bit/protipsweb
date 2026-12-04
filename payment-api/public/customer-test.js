document.addEventListener("DOMContentLoaded", function () {
  var button = document.getElementById("test-button");
  var status = document.getElementById("status");
  if (!button || !status) return;
  button.addEventListener("click", function () {
    button.textContent = "BUTTON WORKS";
    status.textContent = "SUCCESS: Chrome executed the button action.";
  });
});