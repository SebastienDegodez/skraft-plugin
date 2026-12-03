import { createDeliveryRun } from '../../../../plugins/skraft-framework/engine/application/architecture/delivery-run-usecase.mjs'
import { designHost } from '../design-run/support.mjs'

export { InMemoryArchitectureForge, InMemoryArchitectureRepository, story } from '../design-run/support.mjs'

/**
 * A working copy whose forge holds the given issues, with the delivery run of a story and the
 * pipeline run that follows it.
 * @param {Parameters<typeof designHost>[0]} [options]
 */
export const deliveryHost = (options = {}) => {
  const delivery = designHost(options)
  return {
    ...delivery,
    /** The design run of the same working copy. @param {object} request */
    design: delivery.start,
    /** @param {object} request */
    start: (request) => createDeliveryRun(delivery.deps).start(request),
  }
}
