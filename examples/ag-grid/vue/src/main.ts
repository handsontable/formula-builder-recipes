import { createApp } from "vue";
import App from "./App.vue";
import { requireEl } from "./dom";

createApp(App).mount(requireEl("app"));
