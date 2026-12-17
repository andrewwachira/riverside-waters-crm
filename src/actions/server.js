'use server'
import db from "@/lib/db";
import User from "@/lib/db/models/User";
import Test from "@/lib/db/models/Test";
import Client from "@/lib/db/models/Client";
import bcryptjs from "bcryptjs";
import { signIn,auth } from "@/auth";
import Filter from "@/lib/db/models/Filter";
import Visit from "@/lib/db/models/Visit";
import { siteUrl } from "@/lib/utils/siteUrl";
import PurificationSystem from "@/lib/db/models/PurificationSystem";
import { resolveClientSystem, systemRecordsQuery, labelOf, checkSystemInput } from "@/lib/purificationSystems/server";
import System from "@/lib/db/models/System";
import AdminActivity from "@/lib/db/models/AdminActivity";
import Notification from "@/lib/db/models/Notification";
import ProcessingQueue from "@/lib/db/models/ProcessingQueue";
import moment from "moment";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import { sortRounds, roundDate, isMissingRound } from "@/lib/utils/filterRounds";
import { sendEmail } from "@/lib/utils/notificationService";
import crypto from "crypto";
import mongoose from "mongoose";
import { CredentialsSignin } from "@auth/core/errors";

export async function createUser(name, email, phoneNumber,password) {
    try{
        // Validate on the server too: this action can be called without the sign-up form
        const cleanName = String(name ?? "").trim();
        const cleanEmail = String(email ?? "").trim().toLowerCase();
        const cleanPhone = normalizeKenyanPhone(phoneNumber);
        if(!cleanName){
            return {status:422, message:"Name is required."};
        }
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)){
            return {status:422, message:"Please enter a valid email address."};
        }
        if(!cleanPhone){
            return {status:422, message:"Enter a valid Kenyan mobile number, e.g. 0712 345 678."};
        }
        if(typeof password !== "string" || password.length < 6){
            return {status:422, message:"Password must be at least 6 characters."};
        }

        await db.connect();

        // Enforce the admin limit from Settings here, not only by hiding the form
        const [system, totalAdmins] = await Promise.all([
            System.findOne({}).select("adminAccounts").lean(),
            User.countDocuments(),
        ]);
        const adminLimit = system?.adminAccounts ?? 2; // 2 is the schema default
        if(totalAdmins >= adminLimit){
            return {status:403, message:"The maximum number of admin accounts has been reached. Ask the root admin to add an admin slot."};
        }

        const [existsEmail, existsPhone] = await Promise.all([
            User.findOne({email:cleanEmail}).select("_id").lean(),
            User.findOne({phoneNumber:cleanPhone}).select("_id").lean(),
        ]);
        if(existsEmail){
            return {status: 422,message:"User with the provided email already exists. Go to login and sign in if you opened an account with us."};
        }
        if(existsPhone){
            return {status: 422,message:"User with the provided phone number already exists. Go to login and sign in if you opened an account with us."};
        }

        await new User({
            name:cleanName,
            email:cleanEmail,
            password: bcryptjs.hashSync(password),
            phoneNumber:cleanPhone,
            isSuperAdmin: false,
            isSubAdmin:true,
            isAuthenticated:false
        }).save();

        try {
            await signIn("credentials",{ redirect:false, email:cleanEmail, password });
        } catch (error) {
            // The account exists; only the automatic sign-in failed
            console.error("Auto sign-in after sign-up failed:", error);
            return {status:201, signedIn:false, message:"Account created. Please sign in with your email and password."};
        }
        return {message:"Account created Successfully",status:201, signedIn:true};
    }catch(error){
        return {message:error.message,status:400};
    }
}

export const login = async (email,password) => {
    try{
        await signIn("credentials",{email:String(email ?? "").trim().toLowerCase(),password,redirect:false});
        return {status:200};
    }catch(error){
        // Wrong email/password: authorize() throws a CredentialsSignin with a readable message
        if(error instanceof CredentialsSignin || error?.type === "CredentialsSignin"){
            return {status:401, message:error.message};
        }
        // Anything else (database down, misconfiguration) would surface as Auth.js's
        // "CallbackRouteError. Read more at ..." text, so log it and show a plain message
        console.error("Login failed:", error);
        return {status:500, message:"Sign-in is temporarily unavailable. Please try again in a moment."};
    }
}
export const getLoginDefaults = async () => {
    try {
        await db.connect();
        // Plain values only: a Mongoose document can't be passed to a client component
        const system = await System.findOne().select("googleSignIn adminAccounts -_id").lean();
        const users = await User.countDocuments();
        return ({status:200, system: system ? {googleSignIn: !!system.googleSignIn, adminAccounts: system.adminAccounts} : null, users});
    } catch (error) {
        return ({status:500,error:error.message})
    }
}
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // reset links are valid for 30 minutes
const hashResetToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const escapeHtml = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

// Same reply whether or not the email has an account, so this can't be used to discover admin emails
const RESET_LINK_REPLY = "If an admin account uses that email, a password reset link has been sent to it. The link expires in 30 minutes.";


export const sendResetLink = async (email) => {
    try{
        const cleanEmail = String(email ?? "").trim().toLowerCase();
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)){
            return {status:422, message:"Please enter a valid email address."};
        }
        const baseUrl = siteUrl();
        if(!baseUrl){
            throw new Error("AUTH_URL / NEXTAUTH_URL is not set, so the reset link can't be built");
        }

        await db.connect();
        const user = await User.findOne({email:cleanEmail});
        if(!user){
            return {status:200, message:RESET_LINK_REPLY};
        }

        // Only the hash is stored; the plain token exists only in the email
        const token = crypto.randomBytes(32).toString("hex");
        user.resetTokenHash = hashResetToken(token);
        user.resetTokenExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
        await user.save({validateModifiedOnly:true});

        const link = new URL(`/accounts/reset-password?token=${token}`, baseUrl).toString();
        await sendEmail(
            user.email,
            "Reset your Riverside Water admin password",
            `<p>Hello ${escapeHtml(user.name)},</p>
             <p>We received a request to reset the password for your Riverside Water admin account.</p>
             <p><a href="${link}">Reset your password</a></p>
             <p>This link expires in 30 minutes and can only be used once. If you didn't ask for this, you can ignore this email and your password will stay the same.</p>`,
            { type: "PasswordReset" }
        );
        return {status:200, message:RESET_LINK_REPLY};
    }catch(error){
        console.error("sendResetLink failed:", error);
        return {status:500, message:"We couldn't send the reset email right now. Please try again in a few minutes."};
    }
}

export const resetPassword = async (token, password) => {
    try{
        if(!token){
            return {status:400, message:"This reset link is invalid. Please request a new one."};
        }
        if(typeof password !== "string" || password.length < 6){
            return {status:422, message:"Password must be at least 6 characters."};
        }
        await db.connect();
        const user = await User.findOne({
            resetTokenHash: hashResetToken(token),
            resetTokenExpires: {$gt: new Date()},
        });
        if(!user){
            return {status:400, message:"This reset link is invalid or has expired. Please request a new one."};
        }

        user.password = bcryptjs.hashSync(password);
        user.passwordChangedAt = new Date();  // ends every session that was signed in before
        user.resetTokenHash = undefined;      // the link works only once
        user.resetTokenExpires = undefined;
        await user.save({validateModifiedOnly:true});

        await new AdminActivity({
            name:"PASSWORD RESET",
            activity:{
                admin:user.name,
                adminId:user._id,
                action:`Reset password for ${user.email} using an emailed link`
            },
            date:Date.now()
        }).save();

        return {status:200, message:"Your password has been reset. You can now sign in with your new password."};
    }catch(error){
        console.error("resetPassword failed:", error);
        return {status:500, message:"Something went wrong while resetting your password. Please try again."};
    }
}

// From Profile → Change password: the signed-in admin proves who they are with their current password
export const changePassword = async (currentPassword, newPassword) => {
    try{
        const sessionUser = (await auth())?.user;
        if(!sessionUser?._id){
            return {status:403, message:"Sign in again to change your password."};
        }
        if(typeof newPassword !== "string" || newPassword.length < 6){
            return {status:422, field:"newPassword", message:"Use at least 6 characters."};
        }
        await db.connect();
        const user = await User.findById(sessionUser._id);
        if(!user){
            return {status:403, message:"Sign in again to change your password."};
        }
        if(!bcryptjs.compareSync(String(currentPassword ?? ""), user.password)){
            return {status:400, field:"currentPassword", message:"That isn't your current password."};
        }
        if(bcryptjs.compareSync(newPassword, user.password)){
            return {status:422, field:"newPassword", message:"The new password is the same as the current one."};
        }

        user.password = bcryptjs.hashSync(newPassword);
        user.passwordChangedAt = new Date();  // ends every other signed-in session (see src/auth)
        user.resetTokenHash = undefined;      // an old reset link must not undo this
        user.resetTokenExpires = undefined;
        await user.save({validateModifiedOnly:true});

        // This device's session began before the change too, so sign it in again with the new
        // password: it gets a fresh session and stays signed in, while the others are ended.
        let staySignedIn = true;
        try {
            await signIn("credentials",{email:user.email, password:newPassword, redirect:false});
        } catch (error) {
            console.error("changePassword: fresh session failed:", error.message);
            staySignedIn = false;
        }

        await new AdminActivity({
            name:"PASSWORD CHANGED",
            activity:{
                admin:user.name,
                adminId:user._id,
                action:`Changed the password for ${user.email} from their profile`
            },
            date:Date.now()
        }).save();

        return {status:200, staySignedIn, message: staySignedIn
            ? "Your password has been changed. Other devices have been signed out."
            : "Your password has been changed. Please sign in again with the new password."};
    }catch(error){
        console.error("changePassword failed:", error);
        return {status:500, message:"Something went wrong while changing your password. Please try again."};
    }
}

// ---------- shared client helpers ----------

const NOT_SIGNED_IN_MSG = "This operation is only possible if you are logged in as an admin";
// Server actions can be invoked from any page URL, so each one checks the session itself
const notSignedIn = () => ({status:401, error:NOT_SIGNED_IN_MSG, message:NOT_SIGNED_IN_MSG});

// Escape user text before using it inside a MongoDB $regex
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(String(id ?? ""));

// One shape for every client sent to the browser. `contactPerson` and the flat
// `contactName`/`contactCell` are both included because different pages read each.
function serializeClient(client){
    return {
        _id: client._id.toString(),
        createdAt: client.createdAt?.toDateString(),
        updatedAt: client.updatedAt?.toDateString(),
        firstName: client.firstName,
        lastName: client.lastName,
        phoneNumber: client.phoneNumber,
        county: client.county,
        residence: client.residence,
        contactPerson: {
            name: client.contactPerson?.name ?? "",
            phoneNumber: client.contactPerson?.phoneNumber ?? "",
        },
        contactName: client.contactPerson?.name ?? "",
        contactCell: client.contactPerson?.phoneNumber ?? "",
        dateOfInstallation: client.dateOfInstallation ? new Date(client.dateOfInstallation).toISOString() : null,
        isActive: client.isActive !== false,
    };
}

// Trims and validates the client's own details (location and installation date belong to each
// purification system). Phones are stored as 254XXXXXXXXX (the SMS gateway's format).
function cleanClientInput({firstName,lastName,phoneNumber,contactName,contactCell}){
    const trim = (v) => String(v ?? "").trim().replace(/\s+/g, " ");
    const data = {
        firstName: trim(firstName),
        lastName: trim(lastName),
        phoneNumber: normalizeKenyanPhone(phoneNumber),
        contactName: trim(contactName),
        contactCell: trim(contactCell),
    };
    if(!data.firstName || !data.lastName) return {error:"First and last name are required."};
    if(!data.phoneNumber) return {error:"Enter a valid Kenyan mobile number for the client, e.g. 0712 345 678."};
    if(data.contactCell){
        const cell = normalizeKenyanPhone(data.contactCell);
        if(!cell) return {error:"Enter a valid Kenyan mobile number for the contact person, or leave it blank."};
        data.contactCell = cell;
    }
    return {data};
}

// Phone numbers are unique per client; `exceptId` skips the client being edited
async function phoneTakenByAnotherClient(phoneNumber, exceptId){
    const local = "0" + phoneNumber.slice(3); // also match records not yet migrated to 254 format
    const query = {phoneNumber:{$in:[phoneNumber, local]}};
    if(exceptId) query._id = {$ne:exceptId};
    return Client.findOne(query).select("firstName lastName").lean();
}

/**
 * Registers a client together with their first purification system.
 * input: { firstName, lastName, phoneNumber, contactName, contactCell,
 *          system: { systemTypeId, county, residence, dateOfInstallation, onsiteContact } }
 */
export const createClientWithSystem = async (input = {}) => {
    try {
        const user = (await auth())?.user;
        if(!user) return notSignedIn();
        const {data, error} = cleanClientInput(input);
        if(error) return {status:422, error};
        await db.connect()
        const checked = await checkSystemInput(input.system, {client:{secondaryName:data.contactName}});
        if(checked.error) return {status:422, error:checked.error};
        const taken = await phoneTakenByAnotherClient(data.phoneNumber);
        if(taken) return {status:422, error:`${taken.firstName} ${taken.lastName} is already registered with this phone number.`};

        const {county, residence, dateOfInstallation} = checked.fields;
        const client = new Client({
            firstName:data.firstName,lastName:data.lastName,phoneNumber:data.phoneNumber,
            // Kept on the client too (from its first system) for older screens and exports
            county, residence, dateOfInstallation,
            isActive:true,
            contactPerson:{
                name:data.contactName,
                phoneNumber:data.contactCell
            },
        });
        await client.save();
        let system;
        try {
            system = await new PurificationSystem({clientId:client._id, ...checked.fields, isActive:true}).save();
        } catch (systemError) {
            // Never leave a client without their system
            await Client.deleteOne({_id:client._id});
            throw systemError;
        }
        await new AdminActivity({
            name:"CLIENT REGISTRATION",
            activity : {
                admin: user.name,
                adminId: user._id,
                action: `Registered ${data.firstName} ${data.lastName} with a ${checked.type.name} purification system at ${residence}`
            },
            date:Date.now()
        }).save();
        return {status:201, clientId:String(client._id), systemId:String(system._id)};
    } catch (error) {
        return {status:500, error:error.message};
    }
}

export const getClients = async () => {
    try {
        // auth() returns null when signed out, so don't destructure it directly
        const user = (await auth())?.user;
        if(!user){
            return {message:"This operation is only possible if you are logged in as an admin",status:403};
        }
        await db.connect();
        const clients = await Client.find({}).sort({firstName:1, lastName:1});
        const serClients = [];
        clients.forEach(client => {
            const serialized ={
                _id: client._id.toString(),
                createdAt: client.createdAt.toDateString(),
                updatedAt: client.updatedAt.toDateString(),
                firstName: client.firstName,
                lastName: client.lastName,
                phoneNumber: client.phoneNumber,
                residence: client.residence,
                contactName: client.contactPerson.name,
                contactCell: client.contactPerson.phoneNumber,
                dateOfInstallation: client.dateOfInstallation.toDateString()
            }
            serClients.push(serialized);
        })
       return (serClients);
        
    } catch (error) {
        return {error:error.message};
    }
}

const FILTER_CODES = ["u3", "ro", "pc", "rc"];
const FILTER_LABELS = {u3:"Ultra 3", ro:"Reverse Osmosis", pc:"Post Carbon", rc:"Remineralizing Cartilage"};
const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar date ("YYYY-MM-DD" or a Date) as midnight UTC, the way filter dates are stored
function toDateOnly(value){
    const d = new Date(value);
    if(isNaN(d)) return null;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

// A stored timestamp's calendar day in Kenya, as midnight UTC. Installation dates can be stored at
// UTC midnight (saved on the server) or Nairobi midnight (21:00 UTC the day before); both are the same day here.
function kenyanDay(value){
    const d = new Date(value);
    if(isNaN(d)) return null;
    const [y, m, day] = new Intl.DateTimeFormat("en-CA", {timeZone:"Africa/Nairobi"}).format(d).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, day));
}

// Adds whole months, keeping the day of the month where it exists (31 Jan + 1 month = 28/29 Feb)
function addMonths(date, months){
    const year = date.getUTCFullYear(), month = date.getUTCMonth() + months;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay)));
}

const formatDay = (d) => d.toLocaleDateString("en-GB", {day:"numeric", month:"short", year:"numeric", timeZone:"UTC"});

/**
 * Saves one replacement round for a client.
 *   changeCycle: "Installation" or the round number ("1", "2", ...)
 *   changedOn:   the day the filters were actually installed / changed ("YYYY-MM-DD")
 *   periods:     { u3: 3, ro: 24, ... } months until each changed filter is due again;
 *                the keys are the filters changed in this round
 * Due dates are worked out here: changedOn + period for changed filters, and carried over
 * from the previous round for the rest. The round number is worked out from the date order
 * (changeCycle is only "Installation" or anything else).
 * A change dated before the client's latest round is saved as history only (all filters
 * "Replaced"), so older paperwork can be filled in later without touching current due dates.
 */
export const saveFilterInfo = async ({clientId, systemId, changeCycle, changedOn, periods, adminComments}) => {
    try {
        const user = (await auth())?.user;
        if(!user) return notSignedIn();
        if(!isValidObjectId(clientId)) return {status:404, message:"Client not found."};
        await db.connect();
        const client = await Client.findById(clientId);
        if(!client) return {status:404, message:"Client not found."};
        // Rounds belong to one purification system (the client's only one when no id is given)
        const {system, systems, error:systemError} = await resolveClientSystem(clientId, systemId);
        if(systemError) return {status:422, message:systemError};
        const systemName = systems.length > 1 ? ` (${labelOf(system)})` : "";

        // Which filters change in this round, and for how long
        const changed = FILTER_CODES.filter((code) => periods?.[code] !== undefined && periods?.[code] !== "");
        if(!changed.length) return {status:422, message:"Choose at least one filter."};
        for(const code of changed){
            const months = Number(periods[code]);
            if(!Number.isInteger(months) || months < 1 || months > 24) return {status:422, message:`Choose a replacement period (1-24 months) for every selected filter.`};
        }

        const isInstallation = changeCycle === "Installation";
        if(isInstallation && changed.length !== FILTER_CODES.length) return {status:422, message:"The installation round needs all four filters."};

        // The system's rounds in date order (see filterRounds.js); "latest" is by change date.
        // Missing-information rounds only take part in the numbering: due dates come from known rounds.
        const allRounds = sortRounds(await Filter.find(systemRecordsQuery(system, systems)));
        const rounds = allRounds.filter((r) => !isMissingRound(r));
        const latest = rounds[rounds.length - 1];
        if(isInstallation && rounds.some((r) => r.changeCycle === "Installation")) {
            return {status:422, message:"This purification system already has an installation round. Choose a filter change instead."};
        }
        if(!isInstallation && !rounds.length) return {status:422, message:"This purification system has no filter records yet. The first round must be Installation."};

        // The day the filters were changed: not in the future and not before the installation
        const day = changedOn ? toDateOnly(changedOn) : isInstallation ? kenyanDay(system.dateOfInstallation) : null;
        if(!day) return {status:422, message:"Choose the date the filters were changed."};
        if(day.getTime() > Date.now() + DAY_MS) return {status:422, message:"The change date can't be in the future."};
        const installed = kenyanDay(system.dateOfInstallation);
        if(installed && day < installed) return {status:422, message:`The change date can't be before the installation date (${formatDay(installed)}).`};

        // A round dated before the latest one is history being filled in (older paperwork found later):
        // it is kept for the record only and doesn't change the client's current due dates or reminders.
        const historical = !!latest && day < toDateOnly(roundDate(latest));

        // Due dates: changed filters count from the change date; the rest are carried over from the
        // round just before this one (for a new latest round, that is the current latest)
        const before = [...rounds].reverse().find((r) => toDateOnly(roundDate(r)) <= day) || rounds[0];
        const due = {};
        const status = [];
        for(const code of FILTER_CODES){
            if(changed.includes(code)){
                due[code] = addMonths(day, Number(periods[code]));
                status.push({filterName:code, status:historical ? "Replaced" : "Active"});
            } else {
                due[code] = before[`${code}_ChangeDate`];
                // An unchanged filter that was already past due stays past due
                const prevStatus = before.status?.find((s) => s.filterName === code)?.status;
                status.push({filterName:code, status:historical ? "Replaced" : prevStatus === "Past Due" ? "Past Due" : "Active"});
            }
        }

        const filterInfo = new Filter({
            clientId,
            systemId: system._id,
            changedOn: day,
            u3_ChangeDate: due.u3,
            ro_ChangeDate: due.ro,
            pc_ChangeDate: due.pc,
            rc_ChangeDate: due.rc,
            changeCycle: isInstallation ? "Installation" : "0",   // numbered below, by date
            changeCycleIndex: 0,
            filtersChanged: changed,
            filterChangeHistory: changed.map((code) => ({filterName:code, prevDate:day, nextDate:due[code]})),
            adminId: user._id,
            comments: String(adminComments ?? "").trim(),
            status,
        });
        await filterInfo.save();

        // A new latest round carries every filter's due date, so the round before it is superseded:
        // mark all of its filters "Replaced". The cron and reminders look at every round with an
        // Active filter, so leaving any Active there would send reminders twice.
        if(!historical && latest){
            await Filter.findByIdAndUpdate(latest._id, {
                status: FILTER_CODES.map((code) => ({filterName:code, status:"Replaced"}))
            });
        }

        // A round filled in later can change what later rounds carried over: a filter changed in it and
        // not changed again since is due counting from this change. Walk forward and correct those dates.
        const updatedDue = [];
        if(historical){
            const all = sortRounds([...rounds, filterInfo]);
            const latestId = String(all[all.length - 1]._id);
            const carry = {...due};
            const today = toDateOnly(new Date());
            const fixes = [];
            for(const r of all.slice(all.findIndex((x) => String(x._id) === String(filterInfo._id)) + 1)){
                const set = {};
                let statusList = null;
                for(const code of FILTER_CODES){
                    if((r.filtersChanged || []).includes(code)){ carry[code] = r[`${code}_ChangeDate`]; continue; }
                    if(new Date(r[`${code}_ChangeDate`]).getTime() === new Date(carry[code]).getTime()) continue;
                    set[`${code}_ChangeDate`] = carry[code];
                    if(String(r._id) === latestId){
                        // The client's current due date for this filter changes; keep its status in step
                        statusList = statusList || (r.status || []).map((s) => ({filterName:s.filterName, status:s.status}));
                        const entry = statusList.find((s) => s.filterName === code);
                        if(entry && entry.status !== "Replaced") entry.status = carry[code] < today ? "Past Due" : "Active";
                        updatedDue.push(`${FILTER_LABELS[code]} now due ${formatDay(carry[code])}`);
                    }
                }
                if(statusList) set.status = statusList;
                if(Object.keys(set).length) fixes.push({updateOne:{filter:{_id:r._id}, update:{$set:set}}});
            }
            if(fixes.length) await Filter.bulkWrite(fixes);
        }

        // Number the filter changes 1, 2, 3... in date order, so a round filled in later slots into place
        const ordered = await renumberRounds([...allRounds, filterInfo]);
        const number = isInstallation ? 0 : ordered.findIndex((r) => String(r._id) === String(filterInfo._id)) + 1;
        const label = isInstallation ? "installation" : `filter change ${number}`;

        await new AdminActivity({
            name: "CLIENT FILTER REGISTRATION",
            activity: {
                admin: user.name,
                adminId: user._id,
                action: `Registered filters for ${client.firstName} ${client.lastName}${systemName} (${label}, changed ${formatDay(day)}${historical ? ", added to history" : ""})`
            },
            date: Date.now()
        }).save();

        return {
            status:201,
            historical,
            updatedDue,
            message: historical
                ? `Saved to ${client.firstName} ${client.lastName}'s history${systemName} as ${label}. ${updatedDue.length ? `Updated: ${updatedDue.join("; ")}.` : "Current due dates are unchanged."}`
                : `Filter information for ${client.firstName} ${client.lastName}${systemName} saved`,
        };
    } catch (error) {
        return {status:500, message:error.message};
    }
}
// Numbers a system's filter changes 1, 2, 3... in date order (missing-information rounds included:
// they are changes too). Returns the changes in that order.
async function renumberRounds(rounds){
    const ordered = sortRounds(rounds).filter((r) => r.changeCycle !== "Installation");
    const renumber = ordered
        .map((r, i) => ({r, n:i + 1}))
        .filter(({r, n}) => r.changeCycleIndex !== n || r.changeCycle !== String(n))
        .map(({r, n}) => ({updateOne:{filter:{_id:r._id}, update:{$set:{changeCycleIndex:n, changeCycle:String(n)}}}}));
    if(renumber.length) await Filter.bulkWrite(renumber);
    return ordered;
}

/**
 * Records "missing filter information": a replacement the records show happened (a dash in the
 * sheet) without its date or filters, placed right after one of the system's known rounds.
 * It is numbered like any change, but changes no due dates and never triggers reminders.
 * input: { clientId, systemId, afterRoundId, adminComments }
 */
export const saveMissingRound = async ({clientId, systemId, afterRoundId, adminComments}) => {
    try {
        const user = (await auth())?.user;
        if(!user) return notSignedIn();
        if(!isValidObjectId(clientId)) return {status:404, message:"Client not found."};
        await db.connect();
        const client = await Client.findById(clientId).select("firstName lastName");
        if(!client) return {status:404, message:"Client not found."};
        const {system, systems, error:systemError} = await resolveClientSystem(clientId, systemId);
        if(systemError) return {status:422, message:systemError};
        const systemName = systems.length > 1 ? ` (${labelOf(system)})` : "";

        const allRounds = sortRounds(await Filter.find(systemRecordsQuery(system, systems)));
        const after = allRounds.find((r) => String(r._id) === String(afterRoundId) && !isMissingRound(r));
        if(!after) return {status:422, message:"Choose the recorded change the missing information comes after."};
        const afterDay = toDateOnly(roundDate(after));
        // One entry per gap: a run of dashes means "at least one replacement here"
        if(allRounds.some((r) => isMissingRound(r) && toDateOnly(r.missingAfter).getTime() === afterDay.getTime())){
            return {status:422, message:"There is already a \"missing filter information\" entry after that change."};
        }

        const missingRound = new Filter({
            clientId,
            systemId: system._id,
            missing: true,
            missingAfter: afterDay,
            // Required fields: the due dates of the change it follows (they don't change)
            u3_ChangeDate: after.u3_ChangeDate,
            ro_ChangeDate: after.ro_ChangeDate,
            pc_ChangeDate: after.pc_ChangeDate,
            rc_ChangeDate: after.rc_ChangeDate,
            changeCycle: "0",                // numbered below, by position
            changeCycleIndex: 0,
            filtersChanged: [],
            filterChangeHistory: [],
            adminId: user._id,
            comments: String(adminComments ?? "").trim(),
            status: FILTER_CODES.map((code) => ({filterName:code, status:"Replaced"})),   // never reminded
        });
        await missingRound.save();
        const ordered = await renumberRounds([...allRounds, missingRound]);
        const number = ordered.findIndex((r) => String(r._id) === String(missingRound._id)) + 1;

        await new AdminActivity({
            name: "CLIENT FILTER REGISTRATION",
            activity: { admin: user.name, adminId: user._id,
                action: `Recorded missing filter information for ${client.firstName} ${client.lastName}${systemName} (filter change ${number}, after ${formatDay(afterDay)})` },
            date: Date.now()
        }).save();
        return {status:201, message:`Missing filter information recorded as filter change ${number} for ${client.firstName} ${client.lastName}${systemName}`};
    } catch (error) {
        return {status:500, message:error.message};
    }
}

/** Removes a "missing filter information" entry (e.g. once the real change has been found and entered). */
export const removeMissingRound = async ({filterId}) => {
    try {
        const user = (await auth())?.user;
        if(!user) return notSignedIn();
        if(!isValidObjectId(filterId)) return {status:404, message:"Entry not found."};
        await db.connect();
        const entry = await Filter.findById(filterId);
        if(!entry || !isMissingRound(entry)) return {status:404, message:"That entry no longer exists, or it isn't a missing-information entry."};
        const client = await Client.findById(entry.clientId).select("firstName lastName");
        const others = entry.systemId
            ? await Filter.find({systemId: entry.systemId, _id: {$ne: entry._id}})
            : await Filter.find({clientId: entry.clientId, _id: {$ne: entry._id}});
        await Filter.deleteOne({_id: entry._id});
        await renumberRounds(others);
        await new AdminActivity({
            name: "CLIENT EDIT FILTER INFO",
            activity: { admin: user.name, adminId: user._id,
                action: `Removed a missing filter information entry (after ${formatDay(entry.missingAfter)}) for ${client ? `${client.firstName} ${client.lastName}` : "a client"}` },
            date: Date.now()
        }).save();
        return {status:200};
    } catch (error) {
        return {status:500, message:error.message};
    }
}

// A purification system's rounds (the client's only system when systemId is not given)
export const getFilterData = async (id, systemId) => {
    try {
        const user = (await auth())?.user;
        if(!user){
            return {message:"This operation is only possible if you are logged in as an admin",status:403};
        }
        if(!isValidObjectId(id)) return {status:404, message:"Client not found.", data:[]};
        await db.connect();
        const {system, systems, error} = await resolveClientSystem(id, systemId);
        if(error) return {status:422, message:error, data:[]};
        // Oldest first by change date: callers treat the last entry as the latest change round
        const filterData = sortRounds(await Filter.find(systemRecordsQuery(system, systems)));
        const serialized = [];
        filterData.forEach(filter => {
            const serializedFilter = {
                _id: filter._id.toString(),
                createdAt: filter.createdAt.toDateString(),
                updatedAt: filter.updatedAt.toDateString(),
                changedOn: filter.changedOn ? filter.changedOn.toISOString() : null,
                roundDate: roundDate(filter).toISOString(),
                u3_ChangeDate: filter.u3_ChangeDate.toDateString(),
                ro_ChangeDate : filter.ro_ChangeDate.toDateString(),
                pc_ChangeDate : filter.pc_ChangeDate.toDateString(),
                rc_ChangeDate : filter.rc_ChangeDate.toDateString(),
                changeCycle:filter.changeCycle,
                changeCycleIndex:filter.changeCycleIndex,
                filtersChanged:filter.filtersChanged,
                missing: filter.missing === true,
                missingAfter: filter.missingAfter ? filter.missingAfter.toISOString() : null,
                adminId:filter.adminId,
                comments:filter.comments,
            }
            serialized.push(serializedFilter);
        })
        return {data:serialized};
       
    } catch (error) {
        return {status:500, message:error}
    }
}

export const saveTestInfo = async (florideTest, otherTests, clientID, systemId) => {
    try {
        const user = (await auth())?.user;
        if(!user){
            return {message:"This operation is only possible if you are logged in as an admin",status:403};
        }
        if(!isValidObjectId(clientID)) return {status:404, message:"Client not found."};
        await db.connect();
        const client = await Client.findById(clientID);
        if(!client) return {status:404, message:"Client not found."};
        // The water of one purification system is tested
        const {system, systems, error} = await resolveClientSystem(clientID, systemId);
        if(error) return {status:422, message:error};
        // "ND" is how the laboratory writes "not detected"
        if(/^\s*nd\s*$/i.test(florideTest?.treated)){
            florideTest = {...florideTest, treated:0, treatedNotDetected:true};
        }
        const testInfo =  new Test({
            clientId : clientID,
            systemId : system._id,
            testResults:
                {
                    florideTest,
                    otherTest:otherTests,
                }
        });
        await testInfo.save();
        const activity = new AdminActivity({
            name:"CLIENT TEST DOCUMENTATION",
            activity : {
                admin: user.name,
                adminId: user._id,
                action: `Saved Test results for ${client.firstName} ${client.lastName}${systems.length > 1 ? ` (${labelOf(system)})` : ""}`
            },
            date:Date.now()
        })
        await activity.save();
        return {status:201,message:`Test results for ${client.firstName} ${client.lastName}${systems.length > 1 ? ` (${labelOf(system)})` : ""} saved successfully`}
        
    } catch (error) {
        return {status:500, message:error.message}
    }
}

// The client's own details. Location and installation date are edited on each purification system.
export const editClientData = async({clientId,firstName,lastName,phoneNumber,contactName,contactCell})=> {
    try {
        const user = (await auth())?.user;
        if(!user) return notSignedIn();
        if(!isValidObjectId(clientId)) return {status:404, error:"Client not found."};
        const {data, error} = cleanClientInput({firstName,lastName,phoneNumber,contactName,contactCell});
        if(error) return {status:422, error};
        await db.connect();
        const client = await Client.findById(clientId);
        if(!client) return {status:404, error:"Client not found. The account may have been deleted."};
        const taken = await phoneTakenByAnotherClient(data.phoneNumber, client._id);
        if(taken) return {status:422, error:`${taken.firstName} ${taken.lastName} is already registered with this phone number.`};
        // A secondary contact that is some system's onsite contact can't be removed
        if(!data.contactName && await PurificationSystem.exists({clientId:client._id, "onsiteContact.kind":"secondary"})){
            return {status:422, error:"The secondary contact is the onsite contact of one of this client's purification systems. Choose another onsite contact there first."};
        }
        await Client.updateOne({_id:client._id},{
            firstName:data.firstName,
            lastName:data.lastName,
            phoneNumber:data.phoneNumber,
            "contactPerson.name":data.contactName,
            "contactPerson.phoneNumber":data.contactCell,
        })
        const activity = new AdminActivity({
            name:"CLIENT INFO UPDATE",
            activity : {
                admin: user.name,
                adminId: user._id,
                action: `Updated client info for ${data.firstName} ${data.lastName}`
            },
            date:Date.now()
        })
        await activity.save();
        return{status:200}
    } catch (error) {
        return {status:500,error:error.message}
    }
}


export const editFilterData = async({clientId,filterId,u3_ChangeDate,ro_ChangeDate,pc_ChangeDate,rc_ChangeDate})=> {
    try {
        const user = (await auth())?.user;
        if(!user) return notSignedIn();
        if(!isValidObjectId(filterId) || !isValidObjectId(clientId)) return {status:404, error:"Filter information not found."};
        await db.connect();
        const [filter, client] = await Promise.all([Filter.findById(filterId), Client.findById(clientId)]);
        if(!filter || !client || String(filter.clientId) !== String(client._id)){
            return {status:404, error:"Filter information not found for this client."};
        }
        const dates = {u3:u3_ChangeDate, ro:ro_ChangeDate, pc:pc_ChangeDate, rc:rc_ChangeDate};
        for(const [name, value] of Object.entries(dates)){
            if(!value || isNaN(new Date(value))) return {status:422, error:`Please choose a valid date for the ${name} filter.`};
        }
        // Keep each filter's status in line with its (new) date, otherwise a "Past Due"
        // filter whose date was moved forward never gets reminders again
        const today = new Date();
        today.setHours(0,0,0,0);
        const status = (filter.status || []).map((s) => {
            const entry = {filterName:s.filterName, status:s.status};
            const date = new Date(dates[s.filterName]);
            if(entry.status === "Past Due" && date >= today) entry.status = "Active";
            else if(entry.status === "Active" && date < today) entry.status = "Past Due";
            return entry;
        });
        await Filter.updateOne({_id:filter._id},{
            u3_ChangeDate:new Date(u3_ChangeDate),
            ro_ChangeDate:new Date(ro_ChangeDate),
            pc_ChangeDate:new Date(pc_ChangeDate),
            rc_ChangeDate:new Date(rc_ChangeDate),
            status,
        });
        const activity = new AdminActivity({
            name:"CLIENT EDIT FILTER INFO",
            activity : {
                admin: user.name,
                adminId: user._id,
                action: `Edited filters for ${client.firstName} ${client.lastName}`
            },
            date:Date.now()
        })
        await activity.save();
        return{status:200}
    } catch (error) {
        return {status:500,error:error.message}
    }
}

// Loads the signed-in admin from the database and checks the root-admin flag there,
// so these settings can't be changed by calling the actions directly.
// Returns { admin } on success, or { error } to hand straight back to the caller.
async function requireRootAdmin(){
    const sessionUser = (await auth())?.user;
    if(!sessionUser?._id){
        return {error:{status:403, error:"This operation is only possible if you are logged in as an admin"}};
    }
    await db.connect();
    const admin = await User.findById(sessionUser._id).select("name isSuperAdmin").lean();
    if(!admin?.isSuperAdmin){
        return {error:{status:403, error:"This operation is only privileged to the Root admin of the system"}};
    }
    return {admin};
}

const logAdminActivity = (admin, name, action) => new AdminActivity({
    name,
    activity:{ admin:admin.name, adminId:admin._id, action },
    date:Date.now()
}).save();

export const setGoogleSignIn = async(choice)=> {
    try {
        const {admin, error} = await requireRootAdmin();
        if(error) return error;
        const enabled = choice === true;
        await System.updateOne({}, {googleSignIn:enabled});
        await logAdminActivity(admin, "GOOGLE SIGN IN SETTINGS", `Set google sign in as ${enabled}`);
        return{status:200}
    } catch (error) {
        return {status:500,error:error.message}
    }
}

export const removeAdminSlot = async()=> {
    try {
        const {admin, error} = await requireRootAdmin();
        if(error) return error;
        const system = await System.findOne().select("adminAccounts");
        if(system.adminAccounts <= 1){
            return {status:422, error:"The system must allow at least one admin."};
        }
        const remaining = system.adminAccounts - 1;
        await System.updateOne({_id:system._id}, {adminAccounts:remaining});
        await logAdminActivity(admin, "REMOVE ADMIN SLOT", `Removed admin slot, remaining slots : ${remaining}`);
        return{status:200}
    } catch (error) {
        return {status:500,error:error.message}
    }
}

export const addAdminSlot = async()=> {
    try {
        const {admin, error} = await requireRootAdmin();
        if(error) return error;
        const system = await System.findOne().select("adminAccounts");
        const total = system.adminAccounts + 1;
        await System.updateOne({_id:system._id}, {adminAccounts:total});
        await logAdminActivity(admin, "ADD ADMIN SLOT", `Added an admin slot, total slots : ${total}`);
        return{status:200}
    } catch (error) {
        return {status:500,error:error.message}
    }
}

export const deleteAdmin = async(id)=> {
    try {
        const {admin, error} = await requireRootAdmin();
        if(error) return error;
        if(String(id) === String(admin._id)){
            return {status:422, error:"You can't delete your own account."};
        }
        const target = await User.findById(id).select("name email isSuperAdmin").lean();
        if(!target){
            return {status:404, error:"That admin no longer exists."};
        }
        if(target.isSuperAdmin){
            return {status:422, error:"A Root admin can't be deleted from here."};
        }
        // Their past activity and the filter records they saved are kept for history
        await User.findByIdAndDelete(id);
        await logAdminActivity(admin, "DELETE ADMIN", `Deleted admin account for ${target.name} (${target.email})`);
        return{status:200};
    } catch (error) {
        return {status:500,error:error.message}
    }
}

export const editUserProfile = async(name,phoneNumber,bio,)=> {
    try {
        const user = (await auth())?.user;
        if(!user?._id){
            return {status:403, error:"This operation is only possible if you are logged in as an admin"};
        }
        const cleanPhone = normalizeKenyanPhone(phoneNumber);
        if(!cleanPhone){
            return {status:422, error:"Enter a valid Kenyan mobile number, e.g. 0712 345 678."};
        }
        await db.connect();
        const phoneTaken = await User.findOne({phoneNumber:cleanPhone, _id:{$ne:user._id}}).select("_id").lean();
        if(phoneTaken){
            return {status:422, error:"Another admin already uses this phone number."};
        }
        await User.findByIdAndUpdate(user._id,{name,phoneNumber:cleanPhone,bio},{runValidators:true});
        const activity = new AdminActivity({
            name:"UPDATE ADMIN PROFILE",
            activity : {
                admin: user.name,
                adminId: user._id,
                action: `Updated admin profile for ${name}`
            },
            date:Date.now()
        })
        await activity.save();
        return{status:200};
    } catch (error) {
        return {status:500,error:error.message}
    }
}

export const changeProfilePic = async(uploadedPic)=> {
    try {
        const user = (await auth())?.user;
        if(!user?._id) return notSignedIn();
        await db.connect();
        await User.findByIdAndUpdate(user._id,{image:uploadedPic});
        const activity = new AdminActivity({
            name:"UPDATE ADMIN PROFILE PICTURE",
            activity : {
                admin: user.name,
                adminId: user._id,
                action: `Changed profile profile for ${user.name}`
            },
            date:Date.now()
        })
        await activity.save();
        await db.disconnect();
        return{status:201};
    } catch (error) {
        return {status:500,error:error.message}
    }
}

//dashboard/clients (with pagination)
// Always returns {clients, numClients} (plus `error` on failure) so the page never has to guess the shape
export const getClients2 = async (pageNum,limit) => {
    try {
        if(!(await auth())?.user) return {...notSignedIn(), clients:[], numClients:0};
        const perPage = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
        const page = Math.max(parseInt(pageNum, 10) || 1, 1);
        await db.connect();
        const [numClients, result] = await Promise.all([
            Client.countDocuments(),
            // A stable order, so clients don't repeat or vanish between pages
            Client.find({}).sort({createdAt:-1, _id:-1}).skip((page - 1) * perPage).limit(perPage).lean(),
        ]);
        return {clients: result.map(serializeClient), numClients};
    } catch (error) {
        return {status:500, error:error.message, clients:[], numClients:0};
    }
}
// /dashboard/clients?view=nofilters - clients with no filter record at all (newest first)
export const getClientsWithoutFilters = async (pageNum, limit) => {
    try {
        if(!(await auth())?.user) return {...notSignedIn(), clients:[], numClients:0};
        const perPage = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
        const page = Math.max(parseInt(pageNum, 10) || 1, 1);
        await db.connect();
        const withFilters = await Filter.distinct("clientId");
        const query = {_id: {$nin: withFilters}};
        const [numClients, result] = await Promise.all([
            Client.countDocuments(query),
            Client.find(query).sort({createdAt:-1, _id:-1}).skip((page - 1) * perPage).limit(perPage).lean(),
        ]);
        return {clients: result.map(serializeClient), numClients};
    } catch (error) {
        return {status:500, error:error.message, clients:[], numClients:0};
    }
}
//dashboard/clients (with pagination by year)
export const getClients3 = async (year) => {
    try {
        if(!(await auth())?.user) return {...notSignedIn(), clients:[], year};
        const y = parseInt(year, 10);
        if(!y) return {status:422, error:"Invalid year.", clients:[], year};
        await db.connect();
        const result = await Client.find({
            dateOfInstallation: {
                $gte: new Date(`${y}-01-01T00:00:00Z`),
                $lt: new Date(`${y + 1}-01-01T00:00:00Z`)
            }
        }).sort({dateOfInstallation:1}).lean();
        return {clients: result.map(serializeClient), year:y};
    } catch (error) {
        return {status:500, error:error.message, clients:[], year};
    }
}
// /dashboard/clients
// Matches every word typed against first name, last name, residence or phone,
// so "jane wanjiru" and "0712" both work. Input is escaped before use in $regex.
export const searchClient = async (text) => {
    try {
        if(!(await auth())?.user) return {...notSignedIn(), searchResults:[], numClients:0};
        const words = String(text ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
        if(!words.length) return {searchResults:[], numClients:0};
        const conditions = words.map((word) => {
            const pattern = {$regex: escapeRegex(word), $options:"i"};
            const or = [{firstName:pattern},{lastName:pattern},{residence:pattern},{phoneNumber:pattern}];
            // Let "0712…" also find numbers stored as "254712…"
            const digits = word.replace(/\D/g, "");
            if(digits.length >= 4 && digits.startsWith("0")) or.push({phoneNumber:{$regex:"^254" + escapeRegex(digits.slice(1))}});
            return {$or: or};
        });
        await db.connect();
        const [numClients, result] = await Promise.all([
            Client.countDocuments(),
            Client.find({$and: conditions}).sort({firstName:1, lastName:1}).limit(200).lean(),
        ]);
        return {searchResults: result.map(serializeClient), numClients};
    } catch (error) {
        return {status:500, error:error.message, searchResults:[], numClients:0};
    }
}
// /dashboard/clients/id/
export const getClientData = async(clientId)=> {
    try {
        if(!(await auth())?.user) return notSignedIn();
        if(!isValidObjectId(clientId)) return {status:404, error:"Client not found."};
        await db.connect();
        const [client,filterInfo,testInfo] = await Promise.all([
            Client.findById(clientId),
            Filter.find({clientId}),
            Test.find({clientId}).sort({createdAt:1}),
        ]);
        return {client,filterInfo:sortRounds(filterInfo),testInfo}
    } catch (error) {
        return {status:500,error:error.message}
    }
}

// setStatus may arrive as a boolean or as the strings "true"/"false" (from the URL)
export const changeClientStatus = async(clientId,setStatus)=> {
    try {
        const user = (await auth())?.user;
        if(!user) return notSignedIn();
        if(setStatus !== true && setStatus !== false && setStatus !== "true" && setStatus !== "false"){
            return {status:422, error:"Invalid status."};
        }
        const isActive = setStatus === true || setStatus === "true";
        if(!isValidObjectId(clientId)) return {status:404, error:"Client not found."};
        await db.connect();
        const client = await Client.findByIdAndUpdate(clientId,{isActive},{new:true});
        if(!client) return {status:404, error:"Client not found. The account may have been deleted."};
        const label = isActive ? "Active" : "Inactive";
        const activity = new AdminActivity({
            name:"CHANGE CLIENT STATUS",
            activity : {
                admin: user.name,
                adminId: user._id,
                action: `Changed status for ${client.firstName} ${client.lastName} to ${label}`
            },
            date:Date.now()
        })
        await activity.save();
        return{status:200, isActive, message:`Status Change Operation was successfull. Account status is ${label}`};
    } catch (error) {
        return {status:500,error:error.message}
    }
}

export const deleteClient = async(clientId,clientName)=> {
    try {
        const session = await auth();
        const user = session?.user;
        if(!user){
            return {status:403, error:"This operation is only possible if you are logged in as an admin"};
        }
        // The client page disconnects after rendering, so a connection is not guaranteed here
        await db.connect();
        const client = await Client.findById(clientId);
        if(!client){
            return {status:404, error:"Client not found. The account may already have been deleted."};
        }
        // Remove the client's records too, otherwise the cron keeps queuing reminders for a deleted client
        const filters = await Filter.find({clientId}).select('_id').lean();
        const filterIds = filters.map(f => f._id);
        await Promise.all([
            ProcessingQueue.deleteMany({filterId: {$in: filterIds}}),
            Notification.deleteMany({clientId}),
            Filter.deleteMany({clientId}),
            Test.deleteMany({clientId}),
            PurificationSystem.deleteMany({clientId}),
            Visit.deleteMany({clientId}),
        ]);
        await Client.findByIdAndDelete(clientId);
        const activity = new AdminActivity({
            name:"DELETE CLIENT",
            activity : {
                admin: user.name,
                adminId: user._id,
                action: `Deleted account for ${clientName}`
            },
            date:Date.now()
        })
        await activity.save();
        return{status:200,message:`Permanently deleted ${clientName}'s account.`};
    } catch (error) {
        return {status:500,error:error.message}
    }
}