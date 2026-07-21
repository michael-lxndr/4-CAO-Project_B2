import "./styles.css";
import { bootstrapSimulator } from "./app";

const root = document.querySelector<HTMLDivElement>("#app");
if (!root)
	throw new Error("No se encontró el contenedor principal de la aplicación.");
bootstrapSimulator(root);
