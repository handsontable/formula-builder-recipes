import { runConformanceSuite } from "./conformanceSuite";
import { findExample } from "./examples";

const target = findExample("plain-table");

runConformanceSuite(target, { title: target.name });
