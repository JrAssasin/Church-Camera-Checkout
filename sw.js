/* Freedom Camera Checkout — service worker v3.2.0
   Doesn't cache anything (so updates always show up).
   Its jobs: make the app installable and show notifications. */

self.addEventListener("install",  () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",    () => {});

// a notification arrived from the server — always show it right away
// (iPhone cancels notification permission if one isn't shown)
self.addEventListener("push", event => {
  let data = {};
  try{
    data = event.data ? event.data.json() : {};
  } catch(err){
    data = { title: "Camera Checkout", body: event.data ? event.data.text() : "" };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "Camera Checkout", {
      body      : data.body || "",
      icon      : "/images/icons/icon-192.png",
      badge     : "/images/icons/badge-96.png",
      timestamp : Date.now(),
      data      : { url: data.url || "/" }
    })
  );
});

// tapping a notification opens the app (and, for the weekly one, that week's logs)
self.addEventListener("notificationclick", event => {
  event.notification.close();

  const url  = (event.notification.data && event.notification.data.url) || "/";
  let   week = null;
  try{ week = new URL(url, self.location.origin).searchParams.get("week"); } catch(e){}

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for(const c of list){
        if("focus" in c){
          if(week) c.postMessage({ type: "open-week", week });   // app is already open
          return c.focus();
        }
      }
      return self.clients.openWindow(url);                       // app was closed: ?week=... opens it
    })
  );
});
