document.addEventListener("DOMContentLoaded", function () {
  var form = document.getElementById("login-form");
  var phoneInput = document.getElementById("phone");
  var passwordInput = document.getElementById("password");
  var button = document.getElementById("login-button");
  var status = document.getElementById("status");
  if (!form || !phoneInput || !passwordInput || !button || !status) return;

  var firebaseConfig = {
    apiKey: "AIzaSyAM8rbDtHmITlTF9ucEjbYuoyAiqB8UuZo",
    authDomain: "pro-tipsters-94171.firebaseapp.com",
    projectId: "pro-tipsters-94171",
    storageBucket: "pro-tipsters-94171.firebasestorage.app",
    messagingSenderId: "737923794509",
    appId: "1:737923794509:web:921f6a558c11786beebe04"
  };

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    var phone = phoneInput.value.replace(/\D/g, "");
    var password = passwordInput.value;
    if (!/^\d{9}$/.test(phone)) {
      status.textContent = "Enter your usual 9-digit Pro Tipsters phone number.";
      return;
    }
    if (!password) {
      status.textContent = "Enter your existing account password.";
      return;
    }
    if (!window.firebase || !firebase.auth) {
      status.textContent = "Firebase library did not load. Refresh and try again.";
      return;
    }

    button.disabled = true;
    button.textContent = "Checking sign-in…";
    status.textContent = "Connecting securely to Firebase…";
    try {
      if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
      var result = await firebase.auth().signInWithEmailAndPassword(
        "254" + phone + "@protipsters.app", password
      );
      var idToken = await result.user.getIdToken(true);
      status.textContent = "Firebase sign-in worked. Checking payment API…";
      var response = await fetch("/customer/me", {
        headers: { Authorization: "Bearer " + idToken }
      });
      var apiResult = await response.json().catch(function () { return {}; });
      if (!response.ok || apiResult.authenticated !== true) {
        status.textContent = "Firebase sign-in worked, but API verification failed (HTTP " +
          response.status + "): " + (apiResult.error || "Unknown response");
        return;
      }
      status.textContent = "SUCCESS: Firebase and payment API both verified your account. No payment was made.";
      passwordInput.value = "";
    } catch (error) {
      var code = error && error.code ? error.code : "unknown";
      var messages = {
        "auth/user-not-found": "No account found for that phone number.",
        "auth/wrong-password": "The password is incorrect.",
        "auth/invalid-credential": "The phone number or password is incorrect.",
        "auth/too-many-requests": "Too many attempts. Wait before trying again.",
        "auth/network-request-failed": "Network error. Check your internet connection."
      };
      status.textContent = "Sign-in test failed (" + code + "): " +
        (messages[code] || "Check the details and try again.");
    } finally {
      button.disabled = false;
      button.textContent = "Sign in and test connection";
    }
  });
});