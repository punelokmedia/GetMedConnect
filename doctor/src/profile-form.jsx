import React, { useRef, useState } from 'react';
import './profile-form.css';

const emptyProfile = doctor => ({ name: doctor.name || '', gender: '', age: '', phone: doctor.phone || '', email: doctor.email || '', qualification: '', specialty: doctor.specialty || '', experience: '', registration: doctor.registrationNumber || '', council: '', clinic: '', address: '', city: doctor.city || '', pincode: '', bio: '', modes: [], services: [], photo: '' });

function ProfileSection({ title, icon, Icon, children }) {
  return <section className="mint-panel profile-section">
    <header className="mint-section-heading"><h2><Icon name={icon}/>{title}</h2></header>
    {children}
  </section>;
}

export function ProfileForm({ doctor, savedDraft, onSave, onCancel, Icon, phoneLocked }) {
  const defaults = emptyProfile(doctor);
  const initial = { ...Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, doctor[key] ?? value])), ...savedDraft };
  const [values, setValues] = useState(initial);
  const [service, setService] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const upload = useRef(null);
  const uploadVersion = useRef(0);
  const setFieldError = (name, message) => setFieldErrors(current => ({ ...current, [name]: message }));
  const change = (name, value) => {
    setValues(current => ({ ...current, [name]: value }));
    setFieldError(name, '');
    setNotice('');
  };
  function addService() {
    const next = service.trim();
    if (!next) return;
    if (values.services.length >= 30) { setFieldError('services', 'Add up to 30 services or treatments.'); return; }
    if (!values.services.some(item => item.toLowerCase() === next.toLowerCase())) change('services', [...values.services, next]);
    setService('');
  }
  function photoChanged(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    const version = ++uploadVersion.current;
    setPhotoLoading(false);
    setFieldError('photo', '');
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) { setFieldError('photo', 'Choose a JPG or PNG photo no larger than 5 MB.'); return; }
    const reader = new FileReader();
    setPhotoLoading(true);
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        if (version !== uploadVersion.current) return;
        const canvas = document.createElement('canvas');
        const ratio = Math.min(1, 480 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio));
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const photo = canvas.toDataURL('image/jpeg', .8);
        if (photo.length > 350000) setFieldError('photo', 'The photo is too large after resizing. Choose another photo.');
        else change('photo', photo);
        setPhotoLoading(false);
      };
      image.onerror = () => { if (version === uploadVersion.current) { setFieldError('photo', 'The photo could not be opened.'); setPhotoLoading(false); } };
      image.src = reader.result;
    };
    reader.onerror = () => { if (version === uploadVersion.current) { setFieldError('photo', 'The photo could not be opened. Please try again.'); setPhotoLoading(false); } };
    reader.readAsDataURL(file);
  }
  async function save(event) {
    event.preventDefault();
    if (saving || photoLoading) return;
    const form = event.currentTarget;
    if (!values.modes.length || !values.services.length) {
      if (!values.modes.length) setFieldError('modes', 'Select at least one consultation mode.');
      if (!values.services.length) setFieldError('services', 'Add at least one service or treatment.');
      form.querySelector(values.modes.length ? '#profile-service' : '[name="modes"]').focus();
      return;
    }
    setError(''); setNotice(''); setSaving(true);
    try { await onSave(values); setNotice('Profile saved. Your details are now shared with admin and your active public profile.'); }
    catch (error) {
      if (error.fields) setFieldErrors(Object.fromEntries(Object.entries(error.fields).map(([name, messages]) => [name, messages[0]])));
      else if (error.status === 409) setFieldError('registration', error.message);
      setError(error.message || 'Profile could not be saved. Please try again.');
    }
    finally { setSaving(false); }
  }
  function validation(name) {
    return { 'aria-invalid': fieldErrors[name] ? true : undefined, 'aria-describedby': fieldErrors[name] ? `profile-${name}-error` : undefined };
  }
  function fieldError(name) {
    return fieldErrors[name] && <span className="mint-control-error" id={`profile-${name}-error`} role="alert">{fieldErrors[name]}</span>;
  }
  function field(name, label, options = {}) {
    const { type = 'text', required = true, ...rest } = options;
    return <label className="profile-field">
      <span>{label}{required && <b aria-hidden="true"> *</b>}</span>
      <input name={name} type={type} required={required} value={values[name]} onChange={event => change(name, event.target.value)} {...validation(name)} {...rest}/>
      {fieldError(name)}
    </label>;
  }
  return <div className="profile-editor">
    <header className="mint-header profile-title">
      <div>
        <div className="mint-title"><Icon name="user"/><h1>Doctor Profile</h1></div>
        <p>Manage your professional details, clinic information and profile.</p>
      </div>
    </header>

    <form onSubmit={save} onInvalid={event => {
      const { name, validationMessage } = event.target;
      if (name) setFieldError(name, validationMessage);
    }}>
      <fieldset className="profile-form-fields" disabled={saving}>
        <ProfileSection title="Profile Photo" icon="user" Icon={Icon}>
          <div className="profile-photo-row">
            <div className="mint-portrait profile-photo">
              {values.photo ? <img src={values.photo} alt="Your profile preview"/> : <span aria-hidden="true">{values.name.split(' ').filter(Boolean).slice(0, 2).map(part => part[0]).join('') || 'DR'}</span>}
            </div>
            <div className="profile-photo-copy">
              <h3>Update Photo</h3>
              <p>Upload a clear, professional photo.</p>
              <small id="profile-photo-formats">JPG or PNG, up to 5 MB.</small>
              {fieldError('photo')}
            </div>
            <input ref={upload} hidden type="file" accept="image/jpeg,image/png" onChange={photoChanged}/>
            <button className="mint-button" type="button" aria-describedby="profile-photo-formats" onClick={() => upload.current.click()}><Icon name="user"/>Upload Photo</button>
          </div>
        </ProfileSection>

        <ProfileSection title="Personal Details" icon="user" Icon={Icon}>
          <div className="profile-grid three">
            {field('name', 'Full Name', { maxLength: 200, autoComplete: 'name' })}
            <label className="profile-field">
              <span>Gender<b aria-hidden="true"> *</b></span>
              <select name="gender" required value={values.gender} onChange={event => change('gender', event.target.value)} {...validation('gender')}>
                <option value="">Select gender</option>
                {['Male', 'Female', 'Non-binary', 'Prefer not to say'].map(value => <option key={value}>{value}</option>)}
              </select>
              {fieldError('gender')}
            </label>
            {field('age', 'Age', { type: 'number', required: false, min: 18, max: 120 })}
          </div>
          <div className="profile-grid">
            {field('phone', 'Mobile Number', { type: 'tel', autoComplete: 'tel', pattern: String.raw`[+0-9 \(\)\-]{7,20}`, maxLength: 20, readOnly: phoneLocked })}
            {field('email', 'Email Address', { type: 'email', autoComplete: 'email', required: false })}
          </div>
        </ProfileSection>

        <ProfileSection title="Professional Details" icon="check" Icon={Icon}>
          <div className="profile-grid three">
            {field('qualification', 'Qualification', { placeholder: 'e.g. MBBS, MS (Orthopedics)', maxLength: 200 })}
            {field('specialty', 'Specialty', { list: 'profile-specialties', maxLength: 200 })}
            <datalist id="profile-specialties">
              {['Orthopedics', 'Cardiology', 'Dermatology', 'General Medicine', 'Gynecology', 'IVF', 'Pediatrics'].map(value => <option key={value} value={value}/>)}
            </datalist>
            {field('experience', 'Experience (Years)', { type: 'number', min: 0, max: 80 })}
          </div>
          <div className="profile-grid">
            {field('registration', 'Registration Number (MCI/State)', { maxLength: 100 })}
            {field('council', 'Medical Council', { placeholder: 'e.g. Maharashtra Medical Council', maxLength: 200 })}
          </div>
        </ProfileSection>

        <ProfileSection title="Clinic / Hospital Details" icon="home" Icon={Icon}>
          <div className="profile-grid">
            {field('clinic', 'Clinic / Hospital Name', { maxLength: 200 })}
            <fieldset className="profile-modes" {...validation('modes')}>
              <legend>Consultation Mode <b aria-hidden="true">*</b></legend>
              <div>{['In-Clinic', 'Online'].map(mode => <label key={mode}>
                <input name="modes" type="checkbox" checked={values.modes.includes(mode)} onChange={event => change('modes', event.target.checked ? [...values.modes, mode] : values.modes.filter(value => value !== mode))}/>{mode}
              </label>)}</div>
              {fieldError('modes')}
            </fieldset>
          </div>
          <label className="profile-field">
            <span>Clinic Address<b aria-hidden="true"> *</b></span>
            <textarea name="address" required rows={2} maxLength={500} autoComplete="street-address" value={values.address} onChange={event => change('address', event.target.value)} {...validation('address')}/>
            {fieldError('address')}
          </label>
          <div className="profile-grid">
            {field('city', 'City', { autoComplete: 'address-level2', maxLength: 100 })}
            {field('pincode', 'Pincode', { inputMode: 'numeric', pattern: '[0-9]{6}', maxLength: 6, autoComplete: 'postal-code', title: 'Enter a six-digit pincode' })}
          </div>
        </ProfileSection>

        <ProfileSection title="About You" icon="note" Icon={Icon}>
          <div className="profile-grid">
            <label className="profile-field">
              <span>Short Bio / About the Doctor<b aria-hidden="true"> *</b></span>
              <textarea name="bio" required rows={4} maxLength={250} value={values.bio} onChange={event => change('bio', event.target.value)} placeholder="Tell patients about your experience and approach to care." {...validation('bio')}/>
              <small className="profile-counter">{values.bio.length} / 250</small>
              {fieldError('bio')}
            </label>
            <div className="profile-field">
              <label htmlFor="profile-service">Services / Treatments Offered<b aria-hidden="true"> *</b></label>
              <div className="profile-services">
                {values.services.length > 0 && <div className="profile-tags">{values.services.map(item => <span className="mint-specialty" key={item}>
                  {item}<button type="button" aria-label={`Remove ${item}`} onClick={() => change('services', values.services.filter(value => value !== item))}>×</button>
                </span>)}</div>}
                <div className="profile-service-add">
                  <input id="profile-service" value={service} maxLength={80} placeholder="Add a service" {...validation('services')} onChange={event => { setService(event.target.value); setFieldError('services', ''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addService(); } }}/>
                  <button className="mint-button solid" type="button" onClick={addService} disabled={!service.trim()}>Add Service</button>
                </div>
              </div>
              {fieldError('services')}
            </div>
          </div>
        </ProfileSection>

        {error && <p className="notice notice-error" role="alert">{error}</p>}
        {notice && <p className="notice notice-success" role="status">{notice}</p>}
        <div className="mint-account profile-form-actions">
          <button type="button" className="mint-button" onClick={onCancel}>Cancel</button>
          <button className="mint-button solid" type="submit" disabled={saving || photoLoading}><Icon name="check"/>{saving ? 'Saving...' : photoLoading ? 'Preparing photo...' : 'Save Changes'}</button>
        </div>
      </fieldset>
    </form>
  </div>;
}
