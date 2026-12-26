interface AdminAccess {
  signedIn: boolean
  admin: boolean
}

export default defineNuxtRouteMiddleware(async (to) => {
  const requestFetch = useRequestFetch()
  try {
    const access = await requestFetch<AdminAccess>('/api/auth/access')
    if (access.admin) return
    if (!access.signedIn) {
      return navigateTo({ path: '/login', query: { returnTo: to.path } })
    }
  }
  catch {
    return navigateTo({ path: '/login', query: { returnTo: to.path } })
  }

  return abortNavigation(createError({ statusCode: 403, statusMessage: 'Forbidden' }))
})
