import { Component, type ReactNode } from "react";
import { errText } from "../api";

/** A part that breaks shows this instead of taking the whole window down. */
export class Catch extends Component<{ children: ReactNode }, { error: string | null }> {
  state: { error: string | null } = { error: null };
  static getDerivedStateFromError(e: unknown) {
    return { error: errText(e) };
  }
  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <div className="page">
        <p className="err">something broke here: {error}</p>
        <button className="btn mt" onClick={() => this.setState({ error: null })}>try again</button>
      </div>
    );
  }
}
