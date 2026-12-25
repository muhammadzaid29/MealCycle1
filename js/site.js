$("menu").onclick = () => $("bar").classList.toggle("open");
backend("/me").then((me) => {
  $("account").innerHTML = `<a class="btn light" href="${me.role}.html">My dashboard</a>`;
}).catch(() => {});
