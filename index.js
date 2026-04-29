const express = require('express')
const cors = require('cors')
const mongoose = require('mongoose')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const multer = require('multer')
const axios = require('axios')
const FormData = require('form-data')
require('dotenv').config()

const { User, Document } = require('./models')
const authMiddleware = require('./middleware')

const app = express()
app.use(cors({ origin: '*' }))
app.use(express.json())

const upload = multer({ storage: multer.memoryStorage() })

// ─── MONGODB CONNECTION ───────────────────────────────────────────
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.log('MongoDB error:', err.message))

// ─── AUTH ROUTES ─────────────────────────────────────────────────

// SIGNUP
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body

    if (!name || !email || !password)
      return res.status(400).json({ error: 'Name, email and password are required' })

    if (password.length < 6)
      return res.status(400).json({ error: 'Password must be at least 6 characters' })

    const existing = await User.findOne({ email: email.toLowerCase() })
    if (existing)
      return res.status(400).json({ error: 'Email already registered. Please login.' })

    // Hash password with bcrypt (10 salt rounds)
    const hashedPassword = await bcrypt.hash(password, 10)

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password: hashedPassword
    })

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, email: user.email, name: user.name },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    )

    res.status(201).json({
      token,
      user: { id: user._id, name: user.name, email: user.email }
    })

  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// LOGIN
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body

    if (!email || !password)
      return res.status(400).json({ error: 'Email and password are required' })

    const user = await User.findOne({ email: email.toLowerCase() })
    if (!user)
      return res.status(401).json({ error: 'Invalid email or password' })

    // Compare password with bcrypt
    const isMatch = await bcrypt.compare(password, user.password)
    if (!isMatch)
      return res.status(401).json({ error: 'Invalid email or password' })

    const token = jwt.sign(
      { id: user._id, email: user.email, name: user.name },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    )

    res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email }
    })

  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET current user profile
app.get('/api/auth/me', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password')
    res.json(user)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ─── DOCUMENT ROUTES ─────────────────────────────────────────────

// ANALYZE — text input
app.post('/api/analyze', authMiddleware, async (req, res) => {
  try {
    const { text, title } = req.body

    if (!text || text.trim().length < 10)
      return res.status(400).json({ error: 'Text too short' })

    // Forward to ML service
    const mlRes = await axios.post(
      `${process.env.ML_SERVICE_URL}/analyze`,
      { text },
      { timeout: 300000 }
    )

    const mlData = mlRes.data

    // Check if ML service returned an error
    if (mlData.error) {
      return res.status(400).json({ error: mlData.error })
    }

    // Save to MongoDB under this user
    const doc = await Document.create({
      user: req.user.id,
      title: title || 'Untitled Document',
      source: 'text',
      sentence_count: mlData.sentence_count,
      domain_counts: mlData.domain_counts,
      domain_percentages: mlData.domain_percentages,
      sentences: mlData.sentences
    })

    res.json({ ...mlData, _id: doc._id, title: doc.title })

  } catch (err) {
    if (err.code === 'ECONNREFUSED')
      return res.status(503).json({ error: 'ML service not running' })
    res.status(500).json({ error: err.message })
  }
})

// ANALYZE — PDF upload
app.post('/api/analyze-pdf', authMiddleware, upload.single('file'), async (req, res) => {
  try {
    if (!req.file)
      return res.status(400).json({ error: 'No file uploaded' })

    const title = req.body.title || req.file.originalname.replace(/\.[^/.]+$/, '')

    // Forward PDF to ML service
    const form = new FormData()
    form.append('file', req.file.buffer, {
      filename: req.file.originalname,
      contentType: 'application/pdf'
    })

    const mlRes = await axios.post(
      `${process.env.ML_SERVICE_URL}/process-pdf`,
      form,
      { headers: form.getHeaders(), timeout: 300000 }
    )

    const mlData = mlRes.data

    // Check if ML service returned an error
    if (mlData.error) {
      return res.status(400).json({ error: mlData.error })
    }

    const doc = await Document.create({
      user: req.user.id,
      title,
      source: 'pdf',
      sentence_count: mlData.sentence_count,
      domain_counts: mlData.domain_counts,
      domain_percentages: mlData.domain_percentages,
      sentences: mlData.sentences
    })

    res.json({ ...mlData, _id: doc._id, title: doc.title })

  } catch (err) {
    if (err.code === 'ECONNREFUSED')
      return res.status(503).json({ error: 'ML service not running' })
    res.status(500).json({ error: err.message })
  }
})

// GET all documents for logged-in user
app.get('/api/documents', authMiddleware, async (req, res) => {
  try {
    const docs = await Document.find({ user: req.user.id })
      .select('title source sentence_count domain_percentages created_at')
      .sort({ created_at: -1 })
      .limit(50)
    res.json(docs)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET single document
app.get('/api/documents/:id', authMiddleware, async (req, res) => {
  try {
    const doc = await Document.findOne({ _id: req.params.id, user: req.user.id })
    if (!doc) return res.status(404).json({ error: 'Document not found' })
    res.json(doc)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE document
app.delete('/api/documents/:id', authMiddleware, async (req, res) => {
  try {
    await Document.findOneAndDelete({ _id: req.params.id, user: req.user.id })
    res.json({ message: 'Deleted successfully' })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok' }))

const PORT = process.env.PORT || 5000
app.listen(PORT, () => console.log(`Server running on port ${PORT}`))
