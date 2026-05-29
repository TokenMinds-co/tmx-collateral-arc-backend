# Semantic Release & Changelog Automation Guide

## Overview
This project uses **semantic-release** to generate changelogs and GitHub releases based on conventional commit messages. Releases are **manually triggered** via GitHub Actions, giving you full control over when to publish a release.

---

## 🚀 How It Works

### Workflow Structure

#### CI Workflow (Automatic)
- **Trigger**: Every push to `main` branch
- **Actions**:
  1. Run tests
  2. Build the application

#### Release Workflow (Manual)
- **Trigger**: Manually via GitHub Actions tab
- **Actions**:
  1. Analyze commits since last release
  2. Generate CHANGELOG.md
  3. Create GitHub Release with release notes
  4. Commit changelog back to repository

### Conventional Commits
semantic-release analyzes commit messages to determine:
- **What type of release** to create (major, minor, patch)
- **What content** to include in the changelog

---

## 📝 Commit Message Format

### Structure
```
<type>(<scope>): <subject>

<body>

<footer>
```

**Required**: `type` and `subject`  
**Optional**: `scope`, `body`, `footer`

### Commit Types & Version Impact

| Type | Description | Version Impact | Example |
|------|-------------|----------------|---------|
| `feat` | New feature | **MINOR** (0.x.0) | `feat(auth): add social login` |
| `fix` | Bug fix | **PATCH** (0.0.x) | `fix(button): resolve click handler` |
| `perf` | Performance improvement | **PATCH** (0.0.x) | `perf(api): optimize query speed` |
| `refactor` | Code refactoring | **PATCH** (0.0.x) | `refactor(utils): simplify helper` |
| `docs` | Documentation (README scope) | **PATCH** (0.0.x) | `docs(README): update setup guide` |
| `style` | Code style (no logic change) | **No release** | `style: fix formatting` |
| `test` | Adding/updating tests | **No release** | `test: add unit tests` |
| `build` | Build system changes | **No release** | `build: update webpack config` |
| `ci` | CI configuration | **No release** | `ci: update workflow` |
| `chore` | Maintenance tasks | **No release** | `chore: update dependencies` |

### Breaking Changes → MAJOR Version (x.0.0)
To indicate a breaking change, add `BREAKING CHANGE:` in the commit body or footer:

```
feat(api): update authentication flow

BREAKING CHANGE: The authentication API now requires OAuth2 tokens instead of API keys.
```

---

## ✅ Valid Commit Examples

### Feature (Minor Release)
```bash
feat(wallet): add multi-chain support
feat: implement dark mode
feat(ui): add new dashboard component
```

### Bug Fix (Patch Release)
```bash
fix(auth): resolve session timeout issue
fix: correct typo in error message
fix(api): handle null values properly
```

### Breaking Change (Major Release)
```bash
feat(api): redesign user authentication

BREAKING CHANGE: Authentication now uses JWT tokens. Update all API calls to include Authorization header.
```

### Documentation (Patch if README scope)
```bash
docs(README): add deployment instructions
docs: update API documentation
```

### No Release Commits
```bash
chore: update dependencies
test: add unit tests for wallet component
ci: fix workflow permissions
style: format code with prettier
```

---

## 🛡️ Commit Message Validation

### Automatic Validation with Husky + Commitlint
Your commits are automatically validated before they're created:

```bash
git commit -m "invalid message"
# ❌ Error: commit message format invalid
```

```bash
git commit -m "feat: add new feature"
# ✅ Success: commit accepted
```

### Rules Enforced:
- ✅ Type must be one of the allowed types
- ✅ Type must be lowercase
- ✅ Subject is required
- ✅ Subject must not end with a period
- ✅ Header max length: 100 characters
- ✅ Body/footer max line length: 100 characters

---

## 🔧 Setup Instructions

### 1. Install Dependencies
```bash
pnpm install
```

This installs:
- `semantic-release` - Core automation tool
- `@semantic-release/changelog` - Generates CHANGELOG.md
- `@semantic-release/git` - Commits changelog back to repo
- `@semantic-release/github` - Creates GitHub releases
- `@commitlint/cli` & `@commitlint/config-conventional` - Validates commits

### 2. Husky Git Hooks (Already Configured)
The commit-msg hook automatically validates your commit messages.

Test it:
```bash
git commit -m "test: this should work"
git commit -m "invalid commit" # This will fail
```

---

## 🚢 Release Workflow

### Step-by-Step Manual Release

#### 1. Ensure Conventional Commits
Make sure all commits since last release follow conventional commit format:
```bash
git log --oneline
# ✅ feat(auth): add OAuth support
# ✅ fix(ui): resolve button alignment
# ❌ updated some files  <- This won't appear in changelog
```

#### 2. Push Changes to Main
```bash
# Ensure all changes are committed
git add .
git commit -m "feat: your new feature"

# Push to main branch
git push origin main
```

#### 3. Trigger Manual Release
1. Go to your GitHub repository
2. Click on **Actions** tab
3. Select **Manual Release** workflow from the left sidebar
4. Click **Run workflow** button
5. (Optional) Add a reason for the release in the input field
6. Click **Run workflow** to start the process

#### 4. Automatic Process
The release workflow will:
1. ✅ Analyze commits since last release
2. ✅ Determine version bump (major/minor/patch)
3. ✅ Generate CHANGELOG.md
4. ✅ Create git tag automatically
5. ✅ Create GitHub Release with release notes
6. ✅ Commit changelog back to repository

#### 5. View Results
- **GitHub Releases**: `https://github.com/<your-org>/<your-repo>/releases`
- **CHANGELOG.md**: Updated in your repository root
- **Git Tags**: Automatically created by semantic-release

---

## 📋 What to Check After Implementation

### Immediate Checks

1. **Test Commitlint**
   ```bash
   git commit -m "invalid message"  # Should fail
   git commit -m "feat: valid message"  # Should pass
   ```

2. **Check Husky Hook**
   ```bash
   ls -la .husky/commit-msg
   cat .husky/commit-msg  # Should contain commitlint command
   ```

3. **Verify Dependencies**
   ```bash
   pnpm list | grep semantic-release
   pnpm list | grep commitlint
   ```

### GitHub Repository Settings

1. **Enable GitHub Actions**
   - Go to: Settings → Actions → General
   - Ensure "Allow all actions and reusable workflows" is selected

2. **Check Workflow Permissions**
   - Go to: Settings → Actions → General → Workflow permissions
   - Select: "Read and write permissions"
   - ✅ Enable: "Allow GitHub Actions to create and approve pull requests"

3. **Branch Protection (Optional but Recommended)**
   - Protect `main`/`master` branch
   - Require pull request reviews
   - Require status checks to pass

### First Release Test

1. **Make Some Test Commits**
   ```bash
   git commit --allow-empty -m "feat: initial semantic release setup"
   git commit --allow-empty -m "fix: minor bug fix"
   git push origin main
   ```

2. **Manually Trigger Release**
   - Go to: Actions tab in GitHub
   - Select: "Manual Release" workflow
   - Click: "Run workflow"
   - (Optional) Add reason: "Initial release"
   - Click: "Run workflow" button

3. **Monitor Workflow**
   - Watch the "Manual Release" workflow execution
   - Check for any errors in the logs

4. **Verify Output**
   - Check "Releases" page for new release
   - Verify CHANGELOG.md was created
   - Review release notes content
   - Confirm git tag was created automatically

---

## 🐛 Troubleshooting

### Common Issues

#### 1. Workflow Not Triggering
**Problem**: Manual release workflow doesn't appear or won't run  
**Solution**: 
- Check workflow file exists in `.github/workflows/release-workflow.yml`
- Verify GitHub Actions are enabled
- Ensure you're on the Actions tab, not the Code tab
- Check you have proper permissions to trigger workflows

#### 2. Permission Denied Errors
**Problem**: Workflow fails with permission errors  
**Solution**: 
- Update repository settings: Settings → Actions → General → Workflow permissions
- Enable "Read and write permissions"

#### 3. No Release Created
**Problem**: Workflow runs but no release is created  
**Solution**: 
- Check if commits follow conventional commit format
- Ensure there are commits with `feat:`, `fix:`, etc. since last release
- Commits with `chore:`, `ci:`, `style:` don't trigger releases

#### 4. Commitlint Not Working
**Problem**: Invalid commits are not being rejected  
**Solution**: 
```bash
# Reinstall husky hooks
pnpm run prepare

# Make commit-msg executable (Linux/Mac)
chmod +x .husky/commit-msg

# Test manually
echo "invalid message" | npx commitlint
```

#### 5. CHANGELOG.md Not Updated
**Problem**: Release created but CHANGELOG.md missing  
**Solution**: 
- Check `.releaserc.json` has `@semantic-release/changelog` plugin
- Check `.releaserc.json` has `@semantic-release/git` plugin
- Verify workflow has `fetch-depth: 0` in checkout step

---

## 📚 Best Practices

### 1. **Write Clear Commit Messages**
   - Be specific about what changed
   - Use present tense: "add feature" not "added feature"
   - Keep subject under 72 characters

### 2. **Use Scopes Consistently**
   - Good: `feat(auth):`, `feat(wallet):`, `feat(ui):`
   - Helps organize changelog by feature area

### 3. **Document Breaking Changes**
   - Always explain what broke and how to migrate
   - Provide code examples if possible

### 4. **Review Changelog Before Release**
   - Check generated changelog makes sense
   - Ensure all important changes are documented

### 5. **Tag Naming Convention**
   - Use semantic versioning: `v1.0.0`, `v2.1.3`
   - Don't use arbitrary tags

---

## 🔗 Useful Resources

- [Semantic Release Documentation](https://semantic-release.gitbook.io/)
- [Conventional Commits Specification](https://www.conventionalcommits.org/)
- [Semantic Versioning](https://semver.org/)
- [Commitlint Documentation](https://commitlint.js.org/)
- [Medium Guide](https://medium.com/agoda-engineering/automating-versioning-and-releases-using-semantic-release-6ed355ede742)

---

## 📞 Questions?

If you encounter issues or have questions about the changelog automation:
1. Check this guide first
2. Review the troubleshooting section
3. Check GitHub Actions workflow logs
4. Contact the team lead

---

## 🎯 Quick Reference

### Commit Format Cheat Sheet
```bash
# New feature
git commit -m "feat(scope): add amazing feature"

# Bug fix
git commit -m "fix(scope): resolve critical bug"

# Breaking change
git commit -m "feat(scope): redesign API

BREAKING CHANGE: API endpoints have changed. See migration guide."

# No release
git commit -m "chore: update dependencies"
```

### Release Process
```bash
# 1. Make commits (with conventional format)
git commit -m "feat: new feature"
git commit -m "fix: bug fix"

# 2. Push to main
git push origin main

# 3. Manually trigger release via GitHub Actions UI
# Go to: GitHub → Actions → Manual Release → Run workflow

# 4. semantic-release handles versioning and changelog automatically!
```

---

**Last Updated**: February 18, 2026
