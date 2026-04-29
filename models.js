const mongoose = require('mongoose')

// ─── USER SCHEMA ─────────────────────────────────────────────────
const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: true
  },
  created_at: {
    type: Date,
    default: Date.now
  }
})

// ─── DOCUMENT SCHEMA ─────────────────────────────────────────────
const DocumentSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    default: 'Untitled Document'
  },
  source: {
    type: String,
    enum: ['text', 'pdf'],
    default: 'text'
  },
  // Core ML output
  sentence_count: {
    type: Number,
    default: 0
  },
  domain_counts: {
    cognitive: { type: Number, default: 0 },
    affective: { type: Number, default: 0 },
    psychomotor: { type: Number, default: 0 }
  },
  domain_percentages: {
    cognitive: { type: Number, default: 0 },
    affective: { type: Number, default: 0 },
    psychomotor: { type: Number, default: 0 }
  },
  // Each sentence with domain tag and confidence
  sentences: [
    {
      text: String,
      domain: { type: String, enum: ['cognitive', 'affective', 'psychomotor'] },
      confidence: Number,
      scores: {
        cognitive: Number,
        affective: Number,
        psychomotor: Number
      }
    }
  ],
  created_at: {
    type: Date,
    default: Date.now
  }
})

const User = mongoose.model('User', UserSchema)
const Document = mongoose.model('Document', DocumentSchema)

module.exports = { User, Document }
