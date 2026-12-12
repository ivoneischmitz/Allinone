const versao = new URLSearchParams(location.search).get("versao");
if (versao) document.getElementById("versao").textContent = `Versão ${versao}`;
const fechar = document.getElementById("fechar");
fechar.addEventListener("click", () => window.close());
document.addEventListener("keydown", (evento) => evento.key === "Escape" && window.close());
fechar.focus();
