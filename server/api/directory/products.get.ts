import { runDatabaseOperation } from '../../database/client'
import { listDirectoryProducts } from '../../services/directory-products'
import { handleDirectoryError } from '../../utils/directory-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    return await runDatabaseOperation(event, listDirectoryProducts)
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
