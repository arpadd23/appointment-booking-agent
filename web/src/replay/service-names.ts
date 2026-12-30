// What the page calls a Service, in the page's language. A record keeps the company's own Hungarian
// names; on the English page the names come from the strings module, by Service id, so no Hungarian
// name stands in an English sentence. The record itself is never changed (its raw data shows the
// recorded names).

import type { Company } from "../../../src/front-desk";
import type { Strings } from "../strings";

type Services = Company["services"];

/** The Service with this id; the id in quotes when the company has no such Service. */
export function serviceName(services: Services, serviceId: string | undefined, strings: Strings): string {
  const service = services.find((candidate) => candidate.id === serviceId);
  return service ? (strings.services[service.id] ?? service.name) : strings.unknownService(serviceId ?? "?");
}

/** The Service that a Tool's output names only by its recorded name; that name itself when no Service has it. */
export function recordedServiceName(services: Services, name: string, strings: Strings): string {
  const service = services.find((candidate) => candidate.name === name);
  return service ? serviceName(services, service.id, strings) : name;
}
