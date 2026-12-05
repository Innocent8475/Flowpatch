// Fills in your GitHub username (and repo name) in the README and package.json.
// Usage: node scripts/set-repo.mjs <username> [repo]
import { readFileSync, writeFileSync } from 'node:fs'

const [user, repo = 'flowpatch'] = process.argv.slice(2)
if (!user || !/^[\w-]+$/.test(user) || !/^[\w.-]+$/.test(repo)) {
  console.error('Usage: node scripts/set-repo.mjs <username> [repo]')
  process.exit(1)
}

const readme = readFileSync('README.md', 'utf8')
if (!readme.includes('YOUR-USERNAME')) {
  console.error('The links are already filled in. Edit README.md and package.json by hand to change them.')
  process.exit(1)
}
writeFileSync('README.md', readme
  .replaceAll('YOUR-USERNAME.github.io/flowpatch', `${user.toLowerCase()}.github.io/${repo}`)
  .replaceAll('YOUR-USERNAME/flowpatch', `${user}/${repo}`))

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
pkg.homepage = `https://${user.toLowerCase()}.github.io/${repo}/`
pkg.repository = { type: 'git', url: `git+https://github.com/${user}/${repo}.git` }
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n')
console.log(`Done. Live app: ${pkg.homepage}`)
