const campo = document.getElementById("nome");
campo.value = new URLSearchParams(location.search).get("nome") ?? "";
campo.select();

document.getElementById("cancelar").addEventListener("click", () => window.close());
document.addEventListener("keydown", (evento) => evento.key === "Escape" && window.close());
document.getElementById("formulario").addEventListener("submit", (evento) => {
    evento.preventDefault();
    const nome = campo.value.trim();
    if (nome) window.dialogo.renomear(nome);
});
