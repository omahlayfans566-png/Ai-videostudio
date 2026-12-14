/**
 * ProjectForm — shared form for creating and editing a project.
 * Used inside the create modal and the project detail edit panel.
 */
import { useState } from 'react';
import { Input, Textarea, Select } from './ui/Input';
import Button from './ui/Button';
import type { Project } from '../types';

export const ART_STYLES = [
  { value: 'illustrated',   label: 'Illustrated (default)' },
  { value: 'watercolor',    label: 'Watercolour' },
  { value: 'comic',         label: 'Comic Book' },
  { value: 'anime',         label: 'Anime' },
  { value: 'cinematic',     label: 'Cinematic / Realistic' },
  { value: 'children_book', label: "Children's Book" },
  { value: 'oil_painting',  label: 'Oil Painting' },
];

export interface ProjectFormValues {
  title: string;
  description: string;
  story_text: string;
  style: string;
}

interface ProjectFormProps {
  /** Pre-fill values when editing an existing project */
  initial?: Partial<Project>;
  onSubmit: (values: ProjectFormValues) => void;
  onCancel: () => void;
  submitLabel?: string;
  isSubmitting?: boolean;
}

function validate(values: ProjectFormValues): Partial<Record<keyof ProjectFormValues, string>> {
  const errors: Partial<Record<keyof ProjectFormValues, string>> = {};
  if (!values.title.trim()) errors.title = 'Title is required.';
  if (values.title.trim().length > 120) errors.title = 'Title must be 120 characters or fewer.';
  if (values.description.length > 500) errors.description = 'Description must be 500 characters or fewer.';
  return errors;
}

export default function ProjectForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel = 'Create Project',
  isSubmitting = false,
}: ProjectFormProps) {
  const [values, setValues] = useState<ProjectFormValues>({
    title:       initial?.title       ?? '',
    description: initial?.description ?? '',
    story_text:  initial?.story_text  ?? '',
    style:       initial?.style       ?? 'illustrated',
  });
  const [touched, setTouched] = useState<Partial<Record<keyof ProjectFormValues, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const errors = validate(values);
  const showError = (field: keyof ProjectFormValues) =>
    (touched[field] || submitAttempted) ? errors[field] : undefined;

  function set(field: keyof ProjectFormValues, value: string) {
    setValues(prev => ({ ...prev, [field]: value }));
    setTouched(prev => ({ ...prev, [field]: true }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitAttempted(true);
    if (Object.keys(errors).length > 0) return;
    onSubmit(values);
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="px-6 py-5 flex flex-col gap-5">

        <Input
          label="Project title"
          required
          placeholder="e.g. The Lost Kingdom"
          value={values.title}
          onChange={e => set('title', e.target.value)}
          error={showError('title')}
          autoFocus
          maxLength={120}
        />

        <Input
          label="Short description"
          placeholder="A brief summary of your story (optional)"
          value={values.description}
          onChange={e => set('description', e.target.value)}
          error={showError('description')}
          maxLength={500}
          hint={`${values.description.length}/500`}
        />

        <Select
          label="Art style"
          value={values.style}
          onChange={e => set('style', e.target.value)}
          options={ART_STYLES}
          hint="Affects how scene images will be illustrated"
        />

        <Textarea
          label="Story text"
          placeholder="Write or paste your story here. You can split it into scenes later."
          value={values.story_text}
          onChange={e => set('story_text', e.target.value)}
          rows={8}
          hint="Plain text. You can edit this at any time before generating scenes."
        />

      </div>

      {/* Footer */}
      <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 flex-shrink-0">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
