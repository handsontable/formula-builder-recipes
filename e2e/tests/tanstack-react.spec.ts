import { runConformanceSuite } from "./conformanceSuite";
import { findExample } from "./examples";

const target = findExample("tanstack-react");

runConformanceSuite(target, { title: target.name });
